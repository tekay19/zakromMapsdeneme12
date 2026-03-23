"use server";

import { redis } from "@/lib/redis";
import { auth } from "@/auth";
import { maskEmail } from "@/lib/masking";
import { buildGlobalDeepListKeys, buildGlobalSearchCacheKey, normalizeSearchInput } from "@/lib/search/cache-key";
import { PlaceResult } from "@/lib/types";
import { normalizeScrapeStatus } from "@/lib/scraper/status";
import {
    extractPlacesFromSearchReportSnapshot,
    normalizeSearchResultsPayload,
} from "@/lib/search/history-results";
import { withTenantTransaction } from "@/lib/db/tenant-context";

type HistoryResultsResolvedFrom =
    | "redis_p1"
    | "db_p1"
    | "deep_list_cache"
    | "deep_query_index"
    | "search_report"
    | "none";

export type GetSearchHistoryResultsResponse = {
    success: boolean;
    fromCache?: boolean;
    city?: string;
    keyword?: string;
    isDeep?: boolean;
    results?: {
        places: PlaceResult[];
        nextPageToken?: string;
    };
    expired?: boolean;
    message?: string;
    resolvedFrom?: HistoryResultsResolvedFrom;
};

function deepQueryIndexKey(normalizedCity: string, normalizedKeyword: string) {
    return `search:deep:index:global:${normalizedCity}:${normalizedKeyword}`;
}

function debugHistoryResultsLogsEnabled() {
    return process.env.NODE_ENV !== "production" || process.env.SEARCH_HISTORY_DEBUG_LOGS === "true";
}

function debugHistoryResultsLog(...args: unknown[]) {
    if (!debugHistoryResultsLogsEnabled()) return;
    console.log(...args);
}

async function resolveDeepHistoryNextToken(args: {
    normalizedCity: string;
    normalizedKeyword: string;
    nextStart: number;
    cachedCount: number;
}) {
    const nextStart = Math.max(0, Math.floor(args.nextStart));
    if (nextStart <= 0) return undefined;
    if (nextStart < Math.max(0, args.cachedCount)) {
        return `deep:${nextStart}`;
    }

    const rawState = await redis.get(
        buildGlobalDeepListKeys({
            normalizedCity: args.normalizedCity,
            normalizedKeyword: args.normalizedKeyword,
        }).deepStateKey
    );

    try {
        const state = rawState ? (JSON.parse(rawState) as { done?: boolean }) : null;
        return state && state.done === false ? `deep:${nextStart}` : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Cache'den önceki arama sonuçlarını getirir.
 * Kredi DÜŞMEZ - sadece mevcut cache okunur.
 */
async function hydratePlacesForUser(userId: string, places: PlaceResult[]) {
    if (!userId) return places;
    if (!Array.isArray(places) || places.length === 0) return places;

    const placeIds = places.map((p) => p?.place_id).filter(Boolean).slice(0, 300);
    if (placeIds.length === 0) return places;

    const [freshPlaces, leads] = await withTenantTransaction(userId, async (tx) =>
        Promise.all([
            tx.place.findMany({
                where: { googleId: { in: placeIds } },
                select: {
                    googleId: true,
                    phone: true,
                    emails: true,
                    emailScores: true,
                    phones: true,
                    socials: true,
                    website: true,
                    scrapeStatus: true,
                    scrapeFailureCode: true,
                    scrapeFailureMessage: true,
                },
            }),
            tx.lead.findMany({
                where: { userId, place: { googleId: { in: placeIds } } },
                select: { emailUnlocked: true, place: { select: { googleId: true } } },
            }),
        ])
    );

    const freshMap = new Map(freshPlaces.map((p) => [p.googleId, p]));
    const unlockedSet = new Set(leads.filter((l) => l.emailUnlocked).map((l) => l.place.googleId));

    return places.map((p) => {
        const id = p?.place_id;
        if (!id) return p;

        const fresh = freshMap.get(id);
        const emailUnlocked = unlockedSet.has(id);
        const freshEmails = fresh?.emails || [];
        const emailCount = Array.isArray(freshEmails) ? freshEmails.length : 0;

        const out: PlaceResult = { ...p };

        out.emailUnlocked = emailUnlocked;
        out.emailCount = emailCount;
        out.emails = emailUnlocked ? freshEmails : [];
        out.maskedEmails = !emailUnlocked && emailCount > 0 ? freshEmails.slice(0, 1).map(maskEmail) : [];
        out.emailScores = emailUnlocked ? ((fresh?.emailScores as unknown as Record<string, number>) || {}) : {};

        if (fresh) {
            out.phones = Array.isArray(fresh.phones) ? fresh.phones : out.phones;
            out.formatted_phone_number =
                fresh.phone ||
                (Array.isArray(fresh.phones) && fresh.phones.length > 0 ? fresh.phones[0] : out.formatted_phone_number);
            out.socials = (fresh.socials as unknown as PlaceResult["socials"]) ?? out.socials;
            out.website = fresh.website || out.website;
            out.scrapeStatus = normalizeScrapeStatus(fresh.scrapeStatus, out.scrapeStatus || "PENDING");
            out.scrapeFailureCode = fresh.scrapeFailureCode || out.scrapeFailureCode;
            out.scrapeFailureMessage = fresh.scrapeFailureMessage || out.scrapeFailureMessage;
        }

        return out;
    });
}

function mergeUniquePlaces(base: PlaceResult[], extra: PlaceResult[]) {
    const map = new Map<string, PlaceResult>();
    for (const place of base) {
        if (!place?.place_id) continue;
        map.set(place.place_id, place);
    }
    for (const place of extra) {
        if (!place?.place_id) continue;
        if (map.has(place.place_id)) continue;
        map.set(place.place_id, place);
    }
    return Array.from(map.values());
}

async function readCachedPayloadByKey(cacheKey: string, userId: string) {
    const redisRaw = await redis.get(cacheKey);
    if (redisRaw) {
        try {
            return JSON.parse(redisRaw);
        } catch {
            // continue to db fallback
        }
    }

    const dbCache = await withTenantTransaction(userId, async (tx) =>
        tx.searchCache.findUnique({
            where: { queryKey: cacheKey },
            select: { results: true, expiresAt: true },
        })
    );
    if (!dbCache || dbCache.expiresAt <= new Date()) return null;
    return dbCache.results;
}

async function expandDeepCachedPages(args: {
    normalizedCity: string;
    normalizedKeyword: string;
    initialPlaces: PlaceResult[];
    initialNextToken?: string;
    userId: string;
}) {
    const additionalPagesRaw = Number(process.env.HISTORY_DEEP_PREFETCH_PAGES || 1);
    const additionalPages = Number.isFinite(additionalPagesRaw)
        ? Math.max(0, Math.min(5, Math.floor(additionalPagesRaw)))
        : 1;

    let places = args.initialPlaces;
    let nextToken = args.initialNextToken;
    let mergedAny = false;

    for (let i = 0; i < additionalPages; i++) {
        if (!nextToken || !nextToken.startsWith("deep:")) break;
        const pageKey = buildGlobalSearchCacheKey({
            normalizedCity: args.normalizedCity,
            normalizedKeyword: args.normalizedKeyword,
            deepSearch: true,
            pageToken: nextToken,
        });

        const payload = await readCachedPayloadByKey(pageKey, args.userId);
        if (!payload) break;
        const normalized = normalizeSearchResultsPayload(payload);
        if (normalized.places.length === 0) break;

        places = mergeUniquePlaces(places, normalized.places);
        nextToken = normalized.nextPageToken;
        mergedAny = true;
    }

    return {
        places,
        nextToken,
        mergedAny,
    };
}

export async function getSearchHistoryResults(historyId: string): Promise<GetSearchHistoryResultsResponse> {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
        throw new Error("Oturum açmanız gerekiyor.");
    }

    // 1. Get history record
    const history = await withTenantTransaction(userId, async (tx) =>
        tx.searchHistory.findUnique({
            where: { id: historyId },
        })
    );

    if (!history) {
        throw new Error("Arama kaydı bulunamadı.");
    }

    if (history.userId !== userId) {
        throw new Error("Bu aramaya erişim yetkiniz yok.");
    }

    // 2. Build candidate cache keys
    const normalizedCity = normalizeSearchInput(history.city);
    const normalizedKeyword = normalizeSearchInput(history.keyword);
    const deepListDataKey = `search:list:data:global:${normalizedCity}:${normalizedKeyword}`;

    debugHistoryResultsLog(`[GetHistoryResults] ID: ${historyId}, User: ${userId}`);
    debugHistoryResultsLog(`[GetHistoryResults] Query: ${normalizedKeyword} in ${normalizedCity}`);

    // Try both deep and std modes, global and legacy user-specific keys
    const candidates = [
        buildGlobalSearchCacheKey({ normalizedCity, normalizedKeyword, deepSearch: true }),
        buildGlobalSearchCacheKey({ normalizedCity, normalizedKeyword, deepSearch: false }),
        // Fallback for older global keys
        `search:global:${normalizedCity}:${normalizedKeyword}:deep:p1`,
        `search:global:${normalizedCity}:${normalizedKeyword}:std:p1`,
        // Fallback for legacy user-specific keys
        `search:${userId}:${normalizedCity}:${normalizedKeyword}:deep:p1`,
        `search:${userId}:${normalizedCity}:${normalizedKeyword}:std:p1`,
    ];

    const uniqueCandidates = Array.from(new Set(candidates));

    for (const cacheKey of uniqueCandidates) {
        debugHistoryResultsLog(`[GetHistoryResults] Checking key: ${cacheKey}`);

        // 3. Try Redis cache first
        const cachedResults = await redis.get(cacheKey);
        if (cachedResults) {
            debugHistoryResultsLog(`[GetHistoryResults] Found in Redis: ${cacheKey}`);
            try {
                const parsed = JSON.parse(cachedResults);
                const normalized = normalizeSearchResultsPayload(parsed);
                if (normalized.places.length > 0) {
                    let responsePlaces = normalized.places;
                    let responseNextPageToken = normalized.nextPageToken;

                    if (cacheKey.includes(":deep:") && responseNextPageToken?.startsWith("deep:")) {
                        const expanded = await expandDeepCachedPages({
                            normalizedCity,
                            normalizedKeyword,
                            initialPlaces: responsePlaces,
                            initialNextToken: responseNextPageToken,
                            userId,
                        });
                        responsePlaces = expanded.places;
                        responseNextPageToken = expanded.nextToken;
                    }

                    const hydratedPlaces = await hydratePlacesForUser(userId, responsePlaces);
                    return {
                        success: true,
                        fromCache: true,
                        city: history.city,
                        keyword: history.keyword,
                        isDeep: cacheKey.includes(":deep:"),
                        results: {
                            places: hydratedPlaces,
                            nextPageToken: responseNextPageToken,
                        },
                        resolvedFrom: "redis_p1" as HistoryResultsResolvedFrom,
                    };
                }
            } catch {
                // fall through to next candidates
            }
        }

        // 4. Try DB cache fallback
        const dbCache = await withTenantTransaction(userId, async (tx) =>
            tx.searchCache.findUnique({
                where: { queryKey: cacheKey },
            })
        );

        if (dbCache) {
            const isExpired = dbCache.expiresAt <= new Date();
            debugHistoryResultsLog(`[GetHistoryResults] Found in DB: ${cacheKey}, Expired: ${isExpired}`);

            if (!isExpired) {
                const normalized = normalizeSearchResultsPayload(dbCache.results);
                if (normalized.places.length > 0) {
                    let responsePlaces = normalized.places;
                    let responseNextPageToken = normalized.nextPageToken;

                    if (cacheKey.includes(":deep:") && responseNextPageToken?.startsWith("deep:")) {
                        const expanded = await expandDeepCachedPages({
                            normalizedCity,
                            normalizedKeyword,
                            initialPlaces: responsePlaces,
                            initialNextToken: responseNextPageToken,
                            userId,
                        });
                        responsePlaces = expanded.places;
                        responseNextPageToken = expanded.nextToken;
                    }

                    const hydratedPlaces = await hydratePlacesForUser(userId, responsePlaces);

                    // Refresh Redis cache
                    const ttlSeconds = Math.max(1, Math.floor((dbCache.expiresAt.getTime() - Date.now()) / 1000));
                    await redis.set(cacheKey, JSON.stringify(dbCache.results), "EX", ttlSeconds);

                    return {
                        success: true,
                        fromCache: true,
                        city: history.city,
                        keyword: history.keyword,
                        isDeep: cacheKey.includes(":deep:"),
                        results: {
                            places: hydratedPlaces,
                            nextPageToken: responseNextPageToken,
                        },
                        resolvedFrom: "db_p1" as HistoryResultsResolvedFrom,
                    };
                }
            }
        }
    }

    // 5. Deep list cache fallback (for queries that were stored as list data)
    const deepListCached = await redis.get(deepListDataKey);
    if (deepListCached) {
        try {
            const parsed = JSON.parse(deepListCached);
            const normalized = normalizeSearchResultsPayload(parsed);
            if (normalized.places.length > 0) {
                const pageSize = normalized.pageSize || Math.min(60, normalized.places.length);
                const firstPage = normalized.places.slice(0, pageSize);
                const hydratedPlaces = await hydratePlacesForUser(userId, firstPage);
                const nextPageToken = await resolveDeepHistoryNextToken({
                    normalizedCity,
                    normalizedKeyword,
                    nextStart: firstPage.length,
                    cachedCount: normalized.places.length,
                });
                return {
                    success: true,
                    fromCache: true,
                    city: history.city,
                    keyword: history.keyword,
                    isDeep: true,
                    results: {
                        places: hydratedPlaces,
                        nextPageToken,
                    },
                    resolvedFrom: "deep_list_cache" as HistoryResultsResolvedFrom,
                };
            }
        } catch {
            // continue to DB fallback
        }
    }

    const deepListDbCache = await withTenantTransaction(userId, async (tx) =>
        tx.searchCache.findUnique({
            where: { queryKey: deepListDataKey },
        })
    );
    if (deepListDbCache && deepListDbCache.expiresAt > new Date()) {
        const normalized = normalizeSearchResultsPayload(deepListDbCache.results);
        if (normalized.places.length > 0) {
            const pageSize = normalized.pageSize || Math.min(60, normalized.places.length);
            const firstPage = normalized.places.slice(0, pageSize);
            const hydratedPlaces = await hydratePlacesForUser(userId, firstPage);
            const nextPageToken = await resolveDeepHistoryNextToken({
                normalizedCity,
                normalizedKeyword,
                nextStart: firstPage.length,
                cachedCount: normalized.places.length,
            });
            const ttlSeconds = Math.max(1, Math.floor((deepListDbCache.expiresAt.getTime() - Date.now()) / 1000));
            await redis.set(deepListDataKey, JSON.stringify(deepListDbCache.results), "EX", ttlSeconds);
            return {
                success: true,
                fromCache: true,
                city: history.city,
                keyword: history.keyword,
                isDeep: true,
                results: {
                    places: hydratedPlaces,
                    nextPageToken,
                },
                resolvedFrom: "deep_list_cache" as HistoryResultsResolvedFrom,
            };
        }
    }

    // 6. DeepQueryIndex fallback (durable ordered deep IDs in DB)
    if (process.env.DEEP_INDEX_READ_ENABLED !== "false") {
        try {
            const deepIndex = await withTenantTransaction(userId, async (tx) =>
                (tx as any).deepQueryIndex.findUnique({
                    where: { queryKey: deepQueryIndexKey(normalizedCity, normalizedKeyword) },
                    select: { placeIds: true, expiresAt: true },
                })
            );
            if (deepIndex && deepIndex.expiresAt > new Date() && Array.isArray(deepIndex.placeIds)) {
                const ids = deepIndex.placeIds.filter((v: unknown) => typeof v === "string");
                if (ids.length > 0) {
                    const pageSize = Math.max(1, Number(process.env.DEEP_SEARCH_PAGE_SIZE || 60));
                    const sliceIds = ids.slice(0, pageSize);
                    const placesFromDb = await withTenantTransaction(userId, async (tx) =>
                        tx.place.findMany({
                            where: { googleId: { in: sliceIds } },
                        })
                    );
                    if (placesFromDb.length > 0) {
                        const mapped: PlaceResult[] = placesFromDb.map((p) => ({
                            place_id: p.googleId,
                            name: p.name,
                            formatted_address: p.address || undefined,
                            formatted_phone_number: p.phone || (Array.isArray(p.phones) && p.phones.length > 0 ? p.phones[0] : undefined),
                            rating: p.rating ?? undefined,
                            user_ratings_total: p.userRatingsTotal ?? undefined,
                            photos: [],
                            geometry: p.latitude && p.longitude ? { location: { lat: p.latitude, lng: p.longitude } } : undefined,
                            location: p.latitude && p.longitude ? { latitude: p.latitude, longitude: p.longitude } : undefined,
                            website: p.website || undefined,
                            types: p.types || [],
                        }));
                        const hydratedPlaces = await hydratePlacesForUser(userId, mapped);
                        return {
                            success: true,
                            fromCache: true,
                            city: history.city,
                            keyword: history.keyword,
                            isDeep: true,
                            results: {
                                places: hydratedPlaces,
                                nextPageToken: await resolveDeepHistoryNextToken({
                                    normalizedCity,
                                    normalizedKeyword,
                                    nextStart: hydratedPlaces.length,
                                    cachedCount: ids.length,
                                }),
                            },
                            resolvedFrom: "deep_query_index" as HistoryResultsResolvedFrom,
                        };
                    }
                }
            }
        } catch {
            // Migration may not be applied in all environments yet.
        }
    }

    // 7. Search report snapshot fallback
    const report = await withTenantTransaction(userId, async (tx) =>
        tx.searchReport.findUnique({
            where: { searchHistoryId: historyId },
            select: { snapshot: true },
        })
    );
    if (report?.snapshot) {
        const snapshotPlaces = extractPlacesFromSearchReportSnapshot(report.snapshot);
        if (snapshotPlaces.length > 0) {
            const hydratedPlaces = await hydratePlacesForUser(userId, snapshotPlaces);
            return {
                success: true,
                fromCache: false,
                city: history.city,
                keyword: history.keyword,
                isDeep: false,
                results: {
                    places: hydratedPlaces,
                    nextPageToken: undefined,
                },
                resolvedFrom: "search_report" as HistoryResultsResolvedFrom,
            };
        }
    }

    console.warn(`[GetHistoryResults] No valid cache found for ${historyId}`);

    // 7. Cache expired / not found - need to re-search
    return {
        success: false,
        expired: true,
        city: history.city,
        keyword: history.keyword,
        isDeep: false,
        message: "Arama cache'i süresi dolmuş. Yeniden arama yapmanız gerekiyor.",
        resolvedFrom: "none" as HistoryResultsResolvedFrom,
    };
}
