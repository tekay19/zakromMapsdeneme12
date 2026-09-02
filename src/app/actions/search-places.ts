"use server";

import { redis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { acquireLock, releaseLock, waitForValue } from "@/lib/traffic-control";
import { googlePlacesGateway, type GooglePlacesFieldProfile } from "@/lib/gateway/google-places";
import { GridGenerator, Viewport as GridViewport } from "@/lib/grid-generator";
import { PLANS, SubscriptionTier, resolveSubscriptionTier } from "@/lib/plans";
import { auth } from "@/auth";
import { z } from "zod";
import { createHash } from "crypto";
import { addSearchJob } from "@/lib/queue/search-queue";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { maskEmail } from "@/lib/masking";
import { getSearchCreditCost, getSearchPageCreditCost } from "@/lib/constants/pricing";

import { ECONOMICS, getGuardrailState, calculatePlanSpendCeiling } from "@/lib/billing/economics";
import { shouldChargeCacheHit, clearCacheHitCharge, buildCreditMetadata, METERING_CONFIG } from "@/lib/billing/search-metering";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";
import { rateLimit } from "@/lib/auth/rate-limit";
import { buildGlobalDeepListKeys, buildGlobalSearchCacheKey, normalizeSearchInput } from "@/lib/search/cache-key";
import { filterPlacesByLocation } from "@/lib/search/city-filter";
import { withTenantTransaction } from "@/lib/db/tenant-context";
import {
    estimateDeepSearchCredits,
    resolveDeepDiscoveryProfile,
} from "@/lib/search/deep-discovery-config";
import { adaptDeepPrefillBudget } from "@/lib/search/prefill-policy";
import { buildSearchReportSnapshotV1 } from "@/lib/analysis/search-report-snapshot";
import { isMissingSearchReportTableError } from "@/lib/prisma-error-guards";
import {
    recordDeepPrefillCallMetric,
    recordSearchApiCallsForRequest,
    recordSearchCacheHitMetric,
    recordSearchRequestMetric,
    evaluateRuntimeTamperGuard,
} from "@/lib/search/metrics";
import { Prisma } from "@prisma/client";

// Standard search cache TTL: default 7 days, configurable via env.
const SEARCH_CACHE_TTL_SECONDS = Math.max(
    3600,
    Math.floor(Number(process.env.SEARCH_CACHE_TTL_SECONDS || 604800))
);
// Deep search cache TTL: default 30 days. Deep caches represent expensive pre-fetched data.
const DEEP_SEARCH_CACHE_TTL_SECONDS = Math.max(
    86400,
    Math.floor(Number(process.env.DEEP_SEARCH_CACHE_TTL_SECONDS || 2592000))
);
// This lock must outlive long deep-search runs; otherwise concurrent requests can start duplicate scans and double-charge.
const LOCK_TTL_MS = Number(process.env.SEARCH_LOCK_TTL_MS || 20 * 60 * 1000);
const WAIT_FOR_CACHE_MS = 8000;
const WAIT_POLL_MS = 200;
const GLOBAL_RATE_LIMIT_PER_MIN = Number(process.env.GOOGLE_PLACES_GLOBAL_RPM || 0);
const USER_RATE_LIMIT_PER_MIN = Number(process.env.GOOGLE_PLACES_USER_RPM || 0);
const NEGATIVE_CACHE_ENABLED = process.env.NEGATIVE_CACHE_ENABLED !== "false";
const NEGATIVE_CACHE_TTL_SECONDS = Math.min(
    14400, // Max cap: 4 hours
    Math.max(60, Number(process.env.NEGATIVE_CACHE_TTL_SECONDS || 3600)) // Default: 1 hour
);
const DEEP_INDEX_READ_ENABLED = process.env.DEEP_INDEX_READ_ENABLED !== "false";
const DEEP_PREFILL_ADAPTIVE_ENABLED = process.env.DEEP_PREFILL_ADAPTIVE_ENABLED !== "false";

const SearchSchema = z.object({
    city: z.string().trim().min(2, "Şehir adı en az 2 karakter olmalıdır.").max(160, "Şehir adı çok uzun."),
    keyword: z.string().trim().min(2, "Anahtar kelime en az 2 karakter olmalıdır.").max(50, "Anahtar kelime çok uzun."),
    deepSearch: z.boolean().optional().default(false),
});

function createInsufficientCreditsError(requiredCredits: number) {
    const error = new Error(`Yetersiz bakiye. Bu islem icin en az ${requiredCredits} kredi gerekiyor.`) as Error & {
        statusCode?: number;
        code?: string;
    };
    error.statusCode = 402;
    error.code = "INSUFFICIENT_CREDITS";
    return error;
}

type SearchSource = "default" | "explore";

/** Tags a cached payload so callers can tell a cache hit from fresh (already billed) work. */
type CacheHitTag = { cacheHit: true; chargedCredits: number };

function markCacheHit<T extends object>(parsed: T): T & CacheHitTag {
    const tagged = parsed as T & CacheHitTag;
    tagged.cacheHit = true;
    tagged.chargedCredits = 0;
    return tagged;
}

/**
 * Cache hits are billing-neutral inside searchPlacesInternal; the entry points that own the
 * user context settle the cache-hit fee here so dashboard, background-worker and API paths
 * meter the same way. The metering grace window keeps double clicks, refreshes and immediate
 * pagination free. Returns the credits charged (0 inside the grace window).
 */
async function settleCacheHitCharge(args: {
    userId: string;
    city: string;
    keyword: string;
    deepSearch: boolean;
    initialPageToken?: string;
    source: SearchSource;
    meteringChannel: string;
}): Promise<number> {
    const normalizedCity = normalizeSearchInput(args.city);
    const normalizedKeyword = normalizeSearchInput(args.keyword);
    const cacheKey = buildSearchCacheKey({
        userId: args.userId,
        normalizedCity,
        normalizedKeyword,
        deepSearch: args.deepSearch,
        initialPageToken: args.initialPageToken,
    });

    if (!(await shouldChargeCacheHit(args.userId, cacheKey))) return 0;

    const cost = METERING_CONFIG.CACHE_HIT_COST;
    try {
        await withTenantTransaction(args.userId, async (tx: any) => {
            const updated = await tx.user.updateMany({
                where: { id: args.userId, credits: { gte: cost } },
                data: { credits: { decrement: cost } },
            });
            if (updated.count === 0) throw createInsufficientCreditsError(cost);

            await tx.creditTransaction.create({
                data: {
                    userId: args.userId,
                    amount: -cost,
                    type: "CACHE_HIT",
                    description: `"${args.keyword}" için ${args.city} bölgesinde arama (önbellek)`,
                    metadata: buildCreditMetadata({
                        action: "CACHE_HIT",
                        cacheKey,
                        googleApiCalls: 0,
                        estimatedGoogleSpend: 0,
                        chargedCredits: cost,
                        city: normalizedCity,
                        keyword: normalizedKeyword,
                        source: args.source,
                        meteringChannel: args.meteringChannel,
                    }),
                },
            });
        });
    } catch (error) {
        // The charge did not land; do not let the grace window turn the next attempt into a free hit.
        await clearCacheHitCharge(args.userId, cacheKey);
        throw error;
    }
    return cost;
}
type SearchGeoContext = {
    countryCode: string;
    stateCode?: string;
    cityName?: string;
};
type SearchFlags = {
    useMapScraper?: boolean;
    geoContext?: SearchGeoContext;
};
type SearchExecutionResult = {
    places: any[];
    nextPageToken?: string;
    effectiveSource?: SearchSource;
    chargedCredits?: number;
    historyId?: string;
    reportId?: string;
    apiCallsUsed?: number;
};

type SearchBillingMode = "standard" | "external_batch";

type SearchRuntimeOptions = {
    billingMode?: SearchBillingMode;
    forceDeepCacheOnly?: boolean;
    runtimeGuardReason?: string;
    idempotencyKeyHash?: string;
};

function resolveGoogleSearchLocale(geoContext?: SearchGeoContext) {
    const countryCode = String(geoContext?.countryCode || "").trim().toUpperCase();
    if (!countryCode) return {};

    return {
        regionCode: countryCode,
        languageCode: countryCode === "TR" ? "tr" : "en",
    };
}

function shouldUseMapScraper(keyword: string, flags?: SearchFlags) {
    if (flags?.useMapScraper) return true;
    return keyword.trim().toLowerCase().startsWith("scrape:");
}

function stripLegacyScrapePrefix(keyword: string) {
    const trimmed = keyword.trim();
    if (trimmed.toLowerCase().startsWith("scrape:")) {
        return trimmed.slice("scrape:".length).trim();
    }
    return trimmed;
}

function shouldTreatAsStaleEmptyCache(payload: any, initialPageToken?: string) {
    return !initialPageToken && Array.isArray(payload?.places) && payload.places.length === 0;
}

type DeepScanTask = {
    viewport: GridViewport;
    depth: number;
};

function shortHash(value: string) {
    return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function logSearchReportFallback(action: string, userId: string, error: unknown) {
    console.warn("[SearchReportFallback]", {
        action,
        userId,
        prismaCode: (error as { code?: string })?.code || "UNKNOWN",
        timestamp: new Date().toISOString(),
    });
}

function debugSearchLogsEnabled() {
    return process.env.NODE_ENV !== "production" || process.env.SEARCH_DEBUG_LOGS === "true";
}

function debugSearchLog(...args: unknown[]) {
    if (!debugSearchLogsEnabled()) return;
    console.log(...args);
}

type DeepScanStateV1 = {
    v: 1;
    keyword: string; // normalizedKeyword for safety/debug
    city: string; // normalizedCity for safety/debug
    baseGridSize: number;
    recursiveGridSize: number;
    maxPagesPerGrid: number;
    maxDepth: number;
    pageSize: number;

    tasks: DeepScanTask[];
    taskIndex: number;

    // Cursor within the current task
    cellIndex: number;
    cellNextPageToken: string | null;
    cellPageCount: number;
    cellResultCount: number;
    cellUniqueGain: number;

    done: boolean;
    updatedAt: string;
};

type DeepFillStopReason = "target" | "budget" | "exhausted" | "lock_busy" | "low_yield";

type DeepFillSummary = {
    apiCallsUsed: number;
    uniqueAdded: number;
    stopReason: DeepFillStopReason;
};

type CityViewportCacheV1 = {
    v: 1;
    viewport: GridViewport | null;
};

function deepStateKey(normalizedCity: string, normalizedKeyword: string) {
    return buildGlobalDeepListKeys({ normalizedCity, normalizedKeyword }).deepStateKey;
}

async function resolveDeepContinuationToken(args: {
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

    const state = safeJsonParse<DeepScanStateV1>(
        await redis.get(deepStateKey(args.normalizedCity, args.normalizedKeyword))
    );

    return state && !state.done ? `deep:${nextStart}` : undefined;
}

function deepFillLockKey(normalizedCity: string, normalizedKeyword: string) {
    return buildGlobalDeepListKeys({ normalizedCity, normalizedKeyword }).deepFillLockKey;
}

function cityViewportCacheKey(normalizedCity: string) {
    return `search:cityviewport:global:${normalizedCity}`;
}

function negativeSearchCacheKey(normalizedCity: string, normalizedKeyword: string) {
    return `search:negative:global:${normalizedCity}:${normalizedKeyword}`;
}

function deepQueryIndexKey(normalizedCity: string, normalizedKeyword: string) {
    return `search:deep:index:global:${normalizedCity}:${normalizedKeyword}`;
}

async function getQueryHeatScore(queryHeatKey: string): Promise<number> {
    const redisAny = redis as any;
    const incrFn = redisAny?.incr;
    if (typeof incrFn !== "function") return 1;

    try {
        const next = await incrFn.call(redisAny, queryHeatKey);
        const expireFn = redisAny?.expire;
        if (typeof expireFn === "function") {
            await expireFn.call(redisAny, queryHeatKey, 60 * 60 * 24 * 30).catch(() => { });
        }

        const numeric = typeof next === "number" ? next : Number(next);
        return Number.isFinite(numeric) && numeric > 0 ? numeric : 1;
    } catch {
        return 1;
    }
}

function resolveSearchFieldProfile(): GooglePlacesFieldProfile {
    const raw = (process.env.GOOGLE_PLACES_FIELD_PROFILE_DEFAULT || "lite").trim().toLowerCase();
    return raw === "rich" ? "rich" : "lite";
}

function safeJsonParse<T>(raw: string | null): T | null {
    if (!raw) return null;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
}

function cellViewport(parent: GridViewport, gridSize: number, cellIndex: number): GridViewport {
    const size = Math.max(1, Math.floor(gridSize));
    const row = Math.floor(cellIndex / size);
    const col = cellIndex % size;

    const latSpan = parent.northeast.lat - parent.southwest.lat;
    const lngSpan = parent.northeast.lng - parent.southwest.lng;
    const cellLatSize = latSpan / size;
    const cellLngSize = lngSpan / size;

    const swLat = parent.southwest.lat + row * cellLatSize;
    const swLng = parent.southwest.lng + col * cellLngSize;
    const neLat = swLat + cellLatSize;
    const neLng = swLng + cellLngSize;

    return {
        southwest: { lat: swLat, lng: swLng },
        northeast: { lat: neLat, lng: neLng },
    };
}

function parseCityViewport(cityResultPlaces: any[]): GridViewport | null {
    if (!Array.isArray(cityResultPlaces) || cityResultPlaces.length === 0) return null;

    const preferredTypes = [
        "locality",
        "administrative_area_level_3",
        "administrative_area_level_2",
        "administrative_area_level_1",
    ];
    const cityPlace =
        cityResultPlaces.find(
            (p: any) => Array.isArray(p?.types) && p.types.some((t: string) => preferredTypes.includes(t))
        ) || cityResultPlaces[0];

    const viewport = cityPlace?.viewport as any;
    if (!viewport) return null;

    const northeast = viewport.northeast || viewport.high;
    const southwest = viewport.southwest || viewport.low;
    const neLat = Number(northeast?.latitude ?? northeast?.lat ?? 0);
    const neLng = Number(northeast?.longitude ?? northeast?.lng ?? 0);
    const swLat = Number(southwest?.latitude ?? southwest?.lat ?? 0);
    const swLng = Number(southwest?.longitude ?? southwest?.lng ?? 0);

    if (!Number.isFinite(neLat) || !Number.isFinite(neLng) || !Number.isFinite(swLat) || !Number.isFinite(swLng)) {
        return null;
    }

    const parsed: GridViewport = {
        northeast: { lat: neLat, lng: neLng },
        southwest: { lat: swLat, lng: swLng },
    };

    if (
        (parsed.northeast.lat === 0 && parsed.northeast.lng === 0) ||
        parsed.northeast.lat === parsed.southwest.lat ||
        parsed.northeast.lng === parsed.southwest.lng
    ) {
        return null;
    }

    return parsed;
}

async function resolveCityViewport(args: {
    city: string;
    normalizedCity: string;
    userId: string;
    tier: SubscriptionTier;
    geoContext?: SearchGeoContext;
}): Promise<{ viewport: GridViewport | null; apiCallsUsed: number }> {
    const ttlRaw = Number(process.env.CITY_VIEWPORT_CACHE_TTL_SECONDS || 60 * 60 * 24 * 30);
    const ttlSeconds = Number.isFinite(ttlRaw) && ttlRaw > 0 ? Math.floor(ttlRaw) : 60 * 60 * 24 * 30;
    const cacheKey = cityViewportCacheKey(args.normalizedCity);
    const cached = safeJsonParse<CityViewportCacheV1>(await redis.get(cacheKey));
    if (cached?.v === 1) {
        return { viewport: cached.viewport, apiCallsUsed: 0 };
    }

    const cityResult = await googlePlacesGateway.searchText(args.city, {
        pageSize: 5,
        billing: { userId: args.userId, tier: args.tier },
        fieldProfile: "lite",
        ...resolveGoogleSearchLocale(args.geoContext),
    });
    const viewport = parseCityViewport(cityResult.places);

    await redis.set(cacheKey, JSON.stringify({ v: 1, viewport } satisfies CityViewportCacheV1), "EX", Math.max(60, ttlSeconds));
    return { viewport, apiCallsUsed: 1 };
}

async function loadOrInitDeepState(args: {
    normalizedCity: string;
    normalizedKeyword: string;
    cityViewport: GridViewport;
    baseGridSize: number;
    recursiveGridSize: number;
    maxPagesPerGrid: number;
    maxDepth: number;
    pageSize: number;
    ttlSeconds: number;
}) {
    const key = deepStateKey(args.normalizedCity, args.normalizedKeyword);
    const existing = safeJsonParse<DeepScanStateV1>(await redis.get(key));

    // If config changed (pageSize/grid sizing), reset the state to avoid inconsistent pagination.
    const incompatible =
        existing &&
        (existing.v !== 1 ||
            existing.pageSize !== args.pageSize ||
            existing.baseGridSize !== args.baseGridSize ||
            existing.recursiveGridSize !== args.recursiveGridSize ||
            existing.maxPagesPerGrid !== args.maxPagesPerGrid ||
            existing.maxDepth !== args.maxDepth);

    if (existing && !incompatible) {
        return {
            ...existing,
            cellUniqueGain: Number.isFinite(Number((existing as any).cellUniqueGain))
                ? Number((existing as any).cellUniqueGain)
                : 0,
        };
    }

    const fresh: DeepScanStateV1 = {
        v: 1,
        keyword: args.normalizedKeyword,
        city: args.normalizedCity,
        baseGridSize: args.baseGridSize,
        recursiveGridSize: args.recursiveGridSize,
        maxPagesPerGrid: args.maxPagesPerGrid,
        maxDepth: args.maxDepth,
        pageSize: args.pageSize,
        tasks: [{ viewport: args.cityViewport, depth: 0 }],
        taskIndex: 0,
        cellIndex: 0,
        cellNextPageToken: null,
        cellPageCount: 0,
        cellResultCount: 0,
        cellUniqueGain: 0,
        done: false,
        updatedAt: new Date().toISOString(),
    };

    await redis.set(key, JSON.stringify(fresh), "EX", args.ttlSeconds);
    return fresh;
}

async function saveDeepState(normalizedCity: string, normalizedKeyword: string, state: DeepScanStateV1, ttlSeconds: number) {
    state.updatedAt = new Date().toISOString();
    await redis.set(deepStateKey(normalizedCity, normalizedKeyword), JSON.stringify(state), "EX", ttlSeconds);
}

async function upsertDeepQueryIndex(args: {
    normalizedCity: string;
    normalizedKeyword: string;
    placeIds: string[];
    count: number;
    ttlSeconds: number;
}) {
    if (!DEEP_INDEX_READ_ENABLED) return;

    const queryKey = deepQueryIndexKey(args.normalizedCity, args.normalizedKeyword);
    const expiresAt = new Date(Date.now() + Math.max(60, args.ttlSeconds) * 1000);
    try {
        await (prisma as any).deepQueryIndex.upsert({
            where: { queryKey },
            update: {
                placeIds: args.placeIds,
                count: args.count,
                expiresAt,
            },
            create: {
                queryKey,
                normalizedCity: args.normalizedCity,
                normalizedKeyword: args.normalizedKeyword,
                placeIds: args.placeIds,
                count: args.count,
                expiresAt,
            },
        });
    } catch {
        // Keep runtime resilient when migration is not applied yet.
    }
}

async function readDeepQueryIndex(args: {
    normalizedCity: string;
    normalizedKeyword: string;
}): Promise<string[] | null> {
    if (!DEEP_INDEX_READ_ENABLED) return null;
    try {
        const row = await (prisma as any).deepQueryIndex.findUnique({
            where: { queryKey: deepQueryIndexKey(args.normalizedCity, args.normalizedKeyword) },
            select: { placeIds: true, expiresAt: true },
        });
        if (!row || !row.expiresAt || new Date(row.expiresAt) <= new Date()) return null;
        const ids = Array.isArray(row.placeIds) ? row.placeIds.filter((p: unknown) => typeof p === "string") : [];
        return ids.length > 0 ? ids : null;
    } catch {
        return null;
    }
}

async function persistPlaceStubs(places: any[]) {
    if (!Array.isArray(places) || places.length === 0) return;
    const rows = places
        .map((p) => {
            const id = String(p?.place_id || "");
            if (!id) return null;
            const location = p?.geometry?.location || p?.location || {};
            const lat = Number((location as any).lat ?? (location as any).latitude);
            const lng = Number((location as any).lng ?? (location as any).longitude);
            return {
                googleId: id,
                name: String(p?.name || "").trim() || id,
                address: p?.formatted_address || p?.formattedAddress || null,
                phone: p?.formatted_phone_number || p?.nationalPhoneNumber || null,
                website: p?.website || p?.websiteUri || null,
                rating: Number.isFinite(Number(p?.rating)) ? Number(p.rating) : null,
                userRatingsTotal: Number.isFinite(Number(p?.user_ratings_total ?? p?.userRatingCount))
                    ? Number(p?.user_ratings_total ?? p?.userRatingCount)
                    : null,
                latitude: Number.isFinite(lat) ? lat : null,
                longitude: Number.isFinite(lng) ? lng : null,
                types: Array.isArray(p?.types) ? p.types : [],
            };
        })
        .filter((row): row is NonNullable<typeof row> => Boolean(row));

    if (rows.length === 0) return;
    await Promise.resolve((prisma.place as any).createMany?.({
        data: rows,
        skipDuplicates: true,
    })).catch(() => { });
}

async function fillDeepCacheToTarget(args: {
    city: string; // Added raw city for strict filtering
    normalizedCity: string;
    normalizedKeyword: string;
    keyword: string;
    cityViewport: GridViewport;
    billingUserId: string;
    billingTier: SubscriptionTier;
    baseGridSize: number;
    recursiveGridSize: number;
    maxPagesPerGrid: number;
    maxDepth: number;
    pageSize: number;
    listCacheKey: string;
    listDataCacheKey: string;
    ttlSeconds: number;
    targetCount: number;
    apiCallBudget: number;
    geoContext?: SearchGeoContext;
}): Promise<DeepFillSummary> {
    const lockKey = deepFillLockKey(args.normalizedCity, args.normalizedKeyword);
    const lockToken = await acquireLock(lockKey, 30000);
    if (!lockToken) {
        return { apiCallsUsed: 0, uniqueAdded: 0, stopReason: "lock_busy" };
    }

    let summary: DeepFillSummary = {
        apiCallsUsed: 0,
        uniqueAdded: 0,
        stopReason: "exhausted",
    };

    try {
        const [rawPlaces, rawIds] = await Promise.all([
            redis.get(args.listDataCacheKey),
            redis.get(args.listCacheKey),
        ]);

        const parsedPlaces = safeJsonParse<any>(rawPlaces);
        const cachedPlaces: any[] = Array.isArray(parsedPlaces) ? parsedPlaces : (parsedPlaces?.places || []);
        const cachedIds: string[] = (safeJsonParse<string[]>(rawIds) || cachedPlaces.map((p: any) => p?.place_id).filter(Boolean));

        if (cachedPlaces.length >= args.targetCount) {
            summary.stopReason = "target";
            return summary;
        }

        const seen = new Set<string>(cachedIds.filter(Boolean));
        let state = await loadOrInitDeepState({
            normalizedCity: args.normalizedCity,
            normalizedKeyword: args.normalizedKeyword,
            cityViewport: args.cityViewport,
            baseGridSize: args.baseGridSize,
            recursiveGridSize: args.recursiveGridSize,
            maxPagesPerGrid: args.maxPagesPerGrid,
            maxDepth: args.maxDepth,
            pageSize: args.pageSize,
            ttlSeconds: args.ttlSeconds,
        });

        const lowYieldCellLimitRaw = Number(process.env.DEEP_SEARCH_LOW_YIELD_CELL_LIMIT || 16);
        const lowYieldCellLimit = Number.isFinite(lowYieldCellLimitRaw)
            ? Math.max(0, Math.floor(lowYieldCellLimitRaw))
            : 8;
        const lowYieldMinResultsRaw = Number(process.env.DEEP_SEARCH_LOW_YIELD_MIN_RESULTS || args.pageSize * 2);
        const lowYieldMinResults = Math.max(
            args.pageSize,
            Number.isFinite(lowYieldMinResultsRaw) ? Math.floor(lowYieldMinResultsRaw) : args.pageSize * 2
        );

        let consecutiveNoGainCells = 0;
        let budgetLeft = Math.max(0, Math.floor(args.apiCallBudget));
        while (!state.done && budgetLeft > 0 && cachedPlaces.length < args.targetCount) {
            const task = state.tasks[state.taskIndex];
            if (!task) {
                state.done = true;
                break;
            }

            const effectiveGridSize = task.depth > 0 ? Math.max(2, state.recursiveGridSize || args.recursiveGridSize) : state.baseGridSize;
            const gridPoints = GridGenerator.generateGrid(task.viewport, effectiveGridSize);

            if (state.cellIndex >= gridPoints.length) {
                // Next task
                state.taskIndex += 1;
                state.cellIndex = 0;
                state.cellNextPageToken = null;
                state.cellPageCount = 0;
                state.cellResultCount = 0;
                state.cellUniqueGain = 0;
                continue;
            }

            const point = gridPoints[state.cellIndex];
            const locationBias = {
                circle: {
                    center: { latitude: point.lat, longitude: point.lng },
                    radius: point.radius,
                },
            };

            const resp = await googlePlacesGateway.searchText(args.keyword, {
                locationBias,
                pageToken: state.cellNextPageToken || undefined,
                billing: { userId: args.billingUserId, tier: args.billingTier },
                fieldProfile: "lite",
                ...resolveGoogleSearchLocale(args.geoContext),
            });

            budgetLeft -= 1;
            summary.apiCallsUsed += 1;
            await recordDeepPrefillCallMetric().catch(() => { });
            state.cellPageCount += 1;

            const rawNewPlaces = Array.isArray(resp?.places) ? resp.places : [];
            // Filter strictly by city before adding
            const newPlaces = filterPlacesByLocation(rawNewPlaces, args.city);
            await persistPlaceStubs(newPlaces);

            state.cellResultCount += newPlaces.length;

            for (const p of newPlaces) {
                const id = p?.place_id;
                if (!id || seen.has(id)) continue;
                seen.add(id);
                summary.uniqueAdded += 1;
                state.cellUniqueGain += 1;

                // Keep a slim representation for pagination cache.
                cachedIds.push(id);
                cachedPlaces.push({
                    place_id: id,
                    name: p.name,
                    formatted_address: p.formatted_address || p.formattedAddress,
                    rating: p.rating,
                    user_ratings_total: p.user_ratings_total || p.userRatingCount,
                    formatted_phone_number: p.formatted_phone_number || p.nationalPhoneNumber,
                    website: p.website || p.websiteUri,
                    photos: p.photos,
                    types: p.types,
                    opening_hours: p.opening_hours || p.regularOpeningHours,
                    business_status: p.business_status || p.businessStatus,
                    location: p.location,
                });
            }

            const nextTok = resp?.nextPageToken || null;
            const canContinueSameCell = Boolean(nextTok) && state.cellPageCount < state.maxPagesPerGrid;
            state.cellNextPageToken = canContinueSameCell ? nextTok : null;

            if (canContinueSameCell) {
                continue;
            }

            const cellUniqueGain = Math.max(0, Number(state.cellUniqueGain || 0));
            if (cellUniqueGain <= 0) {
                consecutiveNoGainCells += 1;
            } else {
                consecutiveNoGainCells = 0;
            }

            if (
                lowYieldCellLimit > 0 &&
                consecutiveNoGainCells >= lowYieldCellLimit &&
                cachedPlaces.length >= lowYieldMinResults
            ) {
                state.done = true;
                summary.stopReason = "low_yield";
                break;
            }

            // Finished this cell. If we hit the 60-cap and have depth budget, enqueue a sub-task.
            if (state.cellResultCount >= 60 && task.depth < state.maxDepth) {
                const sub = cellViewport(task.viewport, effectiveGridSize, state.cellIndex);
                state.tasks.push({ viewport: sub, depth: task.depth + 1 });
            }

            // Advance to next cell
            state.cellIndex += 1;
            state.cellPageCount = 0;
            state.cellResultCount = 0;
            state.cellUniqueGain = 0;
            state.cellNextPageToken = null;
        }

        // If we ran out of tasks, mark done.
        if (state.taskIndex >= state.tasks.length) {
            state.done = true;
        }

        if (summary.stopReason !== "low_yield") {
            if (cachedPlaces.length >= args.targetCount) {
                summary.stopReason = "target";
            } else if (budgetLeft <= 0 && !state.done) {
                summary.stopReason = "budget";
            } else {
                summary.stopReason = "exhausted";
            }
        }

        await Promise.all([
            redis.set(args.listCacheKey, JSON.stringify(cachedIds), "EX", args.ttlSeconds),
            redis.set(args.listDataCacheKey, JSON.stringify({ places: cachedPlaces, pageSize: args.pageSize }), "EX", args.ttlSeconds),
            saveDeepState(args.normalizedCity, args.normalizedKeyword, state, args.ttlSeconds),
            upsertDeepQueryIndex({
                normalizedCity: args.normalizedCity,
                normalizedKeyword: args.normalizedKeyword,
                placeIds: cachedIds,
                count: cachedIds.length,
                ttlSeconds: args.ttlSeconds,
            }),
        ]);
        return summary;
    } finally {
        await releaseLock(lockKey, lockToken);
    }
}

function buildSearchCacheKey(args: {
    userId: string;
    normalizedCity: string;
    normalizedKeyword: string;
    deepSearch: boolean;
    initialPageToken?: string;
}) {
    // GLOBAL CACHE: key is shared across users; user-specific fields are stripped before caching.
    return buildGlobalSearchCacheKey({
        normalizedCity: args.normalizedCity,
        normalizedKeyword: args.normalizedKeyword,
        deepSearch: args.deepSearch,
        pageToken: args.initialPageToken,
    });
}

function stripJobId(result: any) {
    if (!result || typeof result !== "object") return result;
    if (!("jobId" in result)) return result;
    // Old caches stored `jobId` which should never be shared across users.
    const { jobId: _jobId, ...rest } = result as any;
    return rest;
}

function stripPlaceForCache(place: any) {
    if (!place || typeof place !== "object") return place;
    // Remove user-specific fields before persisting to global/shared cache.
    const out: any = { ...(place as any) };
    delete out.emailUnlocked;
    delete out.emails;
    delete out.maskedEmails;
    delete out.emailScores;
    return out;
}

async function ensureLeadsForUser(userId: string, places: any[]) {
    if (!userId) return;
    if (!Array.isArray(places) || places.length === 0) return;

    const placeIds = places.map((p) => p?.place_id).filter(Boolean).slice(0, 500);
    if (placeIds.length === 0) return;

    const dbPlaces = await withTenantTransaction(userId, async (tx) =>
        tx.place.findMany({
            where: { googleId: { in: placeIds } },
            select: { id: true },
        })
    );
    if (dbPlaces.length === 0) return;

    await withTenantTransaction(userId, async (tx) =>
        tx.lead.createMany({
            data: dbPlaces.map((p) => ({ userId, placeId: p.id, status: "NEW" })),
            skipDuplicates: true,
        })
    );
}

async function hydratePlacesForUser(userId: string, places: any[]) {
    if (!userId) return places;
    if (!Array.isArray(places) || places.length === 0) return places;

    // Cached/shared results may not have user-specific Lead rows yet.
    // Create them best-effort so unlock/export flows work for cache hits too.
    await ensureLeadsForUser(userId, places).catch(() => { });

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

    return places.map((p: any) => {
        const id = p?.place_id;
        if (!id) return p;

        const fresh = freshMap.get(id);
        const emailUnlocked = unlockedSet.has(id);
        const freshEmails = fresh?.emails || [];
        const emailCount = Array.isArray(freshEmails) ? freshEmails.length : 0;

        const out: any = { ...p };

        out.emailUnlocked = emailUnlocked;
        out.emailCount = emailCount;
        out.emails = emailUnlocked ? freshEmails : [];
        out.maskedEmails = !emailUnlocked && emailCount > 0 ? freshEmails.slice(0, 1).map(maskEmail) : [];
        out.emailScores = emailUnlocked ? (fresh?.emailScores || {}) : {};

        if (fresh) {
            out.formatted_phone_number =
                fresh.phone || (Array.isArray(fresh.phones) && fresh.phones.length > 0 ? fresh.phones[0] : out.formatted_phone_number);
            out.phones = Array.isArray(fresh.phones) ? fresh.phones : out.phones;
            out.socials = fresh.socials ?? out.socials;
            out.website = fresh.website || out.website;
            out.scrapeStatus = fresh.scrapeStatus || out.scrapeStatus;
            out.scrapeFailureCode = fresh.scrapeFailureCode || out.scrapeFailureCode;
        }

        return out;
    });
}

export async function executeSearchCore(
    city: string,
    keyword: string,
    userId: string = "default-user",
    initialPageToken?: string,
    deepSearch: boolean = false,
    jobId?: string,
    source: SearchSource = "default",
    flags: SearchFlags = {},
    runtimeOptions: SearchRuntimeOptions = {}
): Promise<SearchExecutionResult> {
    const normalizedCity = normalizeSearchInput(city);
    const normalizedKeyword = normalizeSearchInput(keyword);
    const useMapScraper = shouldUseMapScraper(keyword, flags);
    const billingMode = runtimeOptions.billingMode || "standard";
    const forceDeepCacheOnly = Boolean(runtimeOptions.forceDeepCacheOnly);
    const idempotencyKeyHash = runtimeOptions.idempotencyKeyHash || undefined;
    const isExternalBatch = billingMode === "external_batch";
    // Only publish streaming updates for background jobs where we have a stable jobId.
    const effectiveJobId = jobId;
    const { ip } = await getRequestMeta();

    // Global Cache Keys (Shared across all users)
    const { listCacheKey, listDataCacheKey } = buildGlobalDeepListKeys({ normalizedCity, normalizedKeyword });
    const cacheKey = buildSearchCacheKey({ userId, normalizedCity, normalizedKeyword, deepSearch, initialPageToken });
    const queryHeatKey = `search:query:hits:global:${normalizedCity}:${normalizedKeyword}`;
    const queryHeatScore = await getQueryHeatScore(queryHeatKey);
    const MAX_DEEP_PAGES = Number(process.env.DEEP_SEARCH_MAX_PAGES || 200);

    // Helper to Persist & Publish
    const persistAndPublish = async (placesToSave: any[]) => {
        if (placesToSave.length === 0) return [];

        // 1. Upsert Places and Collect Results
        const enrichedBatch = await Promise.all(placesToSave.map(async (place: any) => {
            // Upsert Place
            const location = place.geometry?.location || place.location || {};
            const lat = (location as any).lat ?? (location as any).latitude;
            const lng = (location as any).lng ?? (location as any).longitude;
            const address = place.formatted_address || place.formattedAddress || null;
            const phone = place.formatted_phone_number || place.nationalPhoneNumber || null;
            const savedPlace = await prisma.place.upsert({
                where: { googleId: place.place_id },
                update: {
                    name: place.name,
                    address,
                    phone,
                    rating: place.rating,
                    userRatingsTotal: place.user_ratings_total,
                    latitude: lat,
                    longitude: lng,
                    types: place.types || [],
                    website: place.website || place.websiteUri || null,
                },
                create: {
                    googleId: place.place_id,
                    name: place.name,
                    address,
                    phone,
                    rating: place.rating,
                    userRatingsTotal: place.user_ratings_total,
                    latitude: lat,
                    longitude: lng,
                    types: place.types || [],
                    website: place.website || place.websiteUri || null,
                }
            });

            // Upsert Lead for User
            const savedLead = await withTenantTransaction(userId, async (tx) =>
                tx.lead.upsert({
                    where: {
                        userId_placeId: {
                            userId,
                            placeId: savedPlace.id
                        }
                    },
                    update: {},
                    create: {
                        userId,
                        placeId: savedPlace.id,
                        status: "NEW"
                    },
                    select: { emailUnlocked: true }
                })
            );

            const emailUnlocked = Boolean(savedLead.emailUnlocked);
            const emailCount = Array.isArray(savedPlace.emails) ? savedPlace.emails.length : 0;
            const plainEmails = emailUnlocked ? (savedPlace.emails || []) : [];
            const maskedEmails = !emailUnlocked && emailCount > 0
                ? (savedPlace.emails || []).slice(0, 1).map(maskEmail)
                : [];

            // Return Enriched Object for Frontend
            return {
                ...place, // Keep original Google props
                name: savedPlace.name,
                formatted_phone_number:
                    savedPlace.phone || (Array.isArray(savedPlace.phones) && savedPlace.phones.length > 0 ? savedPlace.phones[0] : place.formatted_phone_number),
                emails: plainEmails,
                maskedEmails,
                emailCount,
                emailUnlocked,
                emailScores: emailUnlocked ? (savedPlace.emailScores || {}) : {},
                phones: savedPlace.phones || [],
                socials: savedPlace.socials,
                place_id: savedPlace.googleId,
                website: savedPlace.website,
                scrapeStatus: savedPlace.scrapeStatus,
            };
        }));

        // Publish to Redis if Job ID exists
        if (effectiveJobId && enrichedBatch.length > 0) {
            await redis.publish(`search:updates:${effectiveJobId}`, JSON.stringify(enrichedBatch));
        }

        return enrichedBatch;
    };

    // 1. Fetch User and Plan
    let user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
        try {
            user = await prisma.user.create({
                data: {
                    id: userId,
                    email: userId.includes("@") ? userId : `${userId}@zakrom-test.com`,
                    credits: PLANS.FREE.credits,
                    subscriptionTier: "FREE"
                }
            });
        } catch (e) {
            user = await prisma.user.findUnique({ where: { id: userId } });
            if (!user) throw new Error("Kullanıcı oluşturulamadı.");
        }
    }

    // Determine credit cost (charged only on cache-miss)
    // All searches are now deep search by default
    // - Deep search init: 15 Credits
    // - Pagination: 1 Credit
    const isPagination = Boolean(initialPageToken);
    // Determine credit cost and budget limits
    const tier = resolveSubscriptionTier(user.subscriptionTier);
    const plan = PLANS[tier] || PLANS.FREE;

    const STANDARD_PAGE_SIZE = plan.resultsPerSearch;
    const configuredDeepPageSize = Number(process.env.DEEP_SEARCH_PAGE_SIZE || 60);
    const DEEP_PAGE_SIZE = Math.max(10, Math.min(configuredDeepPageSize, 500));
    const fieldProfile = resolveSearchFieldProfile();
    const requestedSource = source;
    let effectiveSource: SearchSource = requestedSource;
    const googleLocale = resolveGoogleSearchLocale(flags.geoContext);

    // --- 1. Rate Limiting (Safety Knobs) ---
    const globalLimit = GLOBAL_RATE_LIMIT_PER_MIN > 0 ? GLOBAL_RATE_LIMIT_PER_MIN : 1000;
    const userLimit = USER_RATE_LIMIT_PER_MIN > 0 ? USER_RATE_LIMIT_PER_MIN : (tier === "BUSINESS" ? 60 : 20);

    // We already have rateLimit calls, but let's reinforce them with the env vars if set
    const bucket = isPagination ? "page" : "search";
    const userRlKey = `rl:${bucket}:user:${userId}`;
    const userRl = await rateLimit(userRlKey, { limit: userLimit, windowMs: 60_000 });
    if (!userRl.allowed) {
        throw new Error("Çok fazla istek. Lütfen biraz bekleyin.");
    }

    // --- 2. Economics & Throttling (Gradual Braking) ---
    // Read current spend to determine guardrail state
    const date = new Date().toISOString().split("T")[0];
    const month = date.slice(0, 7);
    const userSpendKey = `google:spend:user:${userId}:month:${month}`;
    const userSpendRaw = await redis.get(userSpendKey);
    const userSpend = Number(userSpendRaw || 0);

    // Calculate effective plan ceiling ($) based on user's plan price
    const planPrice = Number(plan.price || 0);
    const spendCeiling = calculatePlanSpendCeiling(planPrice);

    const guardrailState = getGuardrailState(userSpend, spendCeiling);

    if (guardrailState === "BLOCKED") {
        throw new Error("Aylık güvenli kullanım limitine ulaştınız. Lütfen destek ekibiyle iletişime geçin.");
    }

    // --- 3. Credit Costs & Budget ---
    const deepProfile = resolveDeepDiscoveryProfile(tier);
    const deepCreditQuote =
        deepSearch && !isPagination
            ? estimateDeepSearchCredits({
                tier,
                profile: {
                    gridSize: deepProfile.gridSize,
                    maxPagesPerGrid: deepProfile.maxPagesPerGrid,
                    maxDepth: deepProfile.maxDepth,
                    apiBudget: deepProfile.apiBudget,
                },
            })
            : null;

    let requiredCredits = 0;
    if (isPagination) {
        const pageLoadCost = getSearchPageCreditCost();
        const exploreCost = getSearchPageCreditCost();
        const allowExplorePagination = process.env.ALLOW_EXPLORE_PAGINATION === "true";

        if (requestedSource === "explore" && !allowExplorePagination) {
            effectiveSource = "default";
            requiredCredits = pageLoadCost;
        } else if (requestedSource === "explore" && user.credits < exploreCost && user.credits >= pageLoadCost) {
            effectiveSource = "default";
            requiredCredits = pageLoadCost;
        } else {
            requiredCredits = requestedSource === "explore" ? exploreCost : pageLoadCost;
        }
    } else {
        requiredCredits = getSearchCreditCost();
        if (deepSearch && deepCreditQuote) {
            requiredCredits = deepCreditQuote.requiredCredits;
        }
    }

    // Always enforce credit check — even external_batch must have sufficient balance
    if (user.credits < requiredCredits) {
        throw createInsufficientCreditsError(requiredCredits);
    }

    // --- 4. Deep Search Parameters & Budget ---
    const gridSize = deepProfile.gridSize;
    const recursiveGridSize = deepProfile.recursiveGridSize;
    const maxPagesPerGrid = deepProfile.maxPagesPerGrid;
    const maxDepth = deepProfile.maxDepth;

    // Apply "Cache Only" mode if guardrail is high
    const MAX_API_CALLS = guardrailState === "CACHE_ONLY" ? 0 : Math.max(1, deepProfile.maxApiCalls);

    // Also user "apiCallBudget" passed to fillDeepCacheToTarget should reflect the throttling
    const deepScanApiBudget = guardrailState === "CACHE_ONLY" ? 0 : Math.min(deepProfile.apiBudget, MAX_API_CALLS);

    // --- EXECUTION OR RETRIEVAL ---
    let limitedPlaces: any[] = [];
    let nextToken: string | undefined = undefined;
    let enrichedPlaces: any[] = [];
    let chargedCredits = 0;
    let cacheHit = false;
    let apiCallsUsed = 0;
    let deepFillSummary: DeepFillSummary = {
        apiCallsUsed: 0,
        uniqueAdded: 0,
        stopReason: "exhausted",
    };
    let deepResultPoolCount = 0;

    // A. Handle "Next Page" of Deep Search (Progressive)
    if (initialPageToken && initialPageToken.startsWith("deep:")) {

        const rawStartIndex = parseInt(initialPageToken.split(":")[1]);
        const startIndex = Number.isFinite(rawStartIndex) ? Math.max(0, rawStartIndex) : NaN;
        if (isNaN(startIndex)) throw new Error("Geçersiz sayfa tokenı.");

        // Deep pagination order: DeepQueryIndex -> Redis deep payloads.
        const [deepIndexedIds, allPlacesParam, allIdsParam] = await Promise.all([
            readDeepQueryIndex({ normalizedCity, normalizedKeyword }),
            redis.get(listDataCacheKey),
            redis.get(listCacheKey),
        ]);

        let allPlaces: any[] = [];
        if (allPlacesParam) {
            const parsed = safeJsonParse<any>(allPlacesParam);
            allPlaces = Array.isArray(parsed) ? parsed : (parsed?.places || []);
        }

        const safeStart = Math.min(startIndex, allPlaces.length);
        let hasEnoughCached = safeStart + DEEP_PAGE_SIZE <= allPlaces.length;
        let didProgressiveSearch = false;

        // PROGRESSIVE DEEP SEARCH: If cache doesn't have enough results and deep state
        // is not done yet, trigger additional API calls to find more results.
        if (!hasEnoughCached && deepSearch && guardrailState === "NORMAL") {
            const deepStateKeyVal = deepStateKey(normalizedCity, normalizedKeyword);
            const existingState = safeJsonParse<DeepScanStateV1>(await redis.get(deepStateKeyVal));

            if (existingState && !existingState.done) {
                // Resolve city viewport for progressive fill
                const cityViewportResult = await resolveCityViewport({ city, normalizedCity, userId, tier, geoContext: flags.geoContext });
                const cityViewport = cityViewportResult.viewport;

                if (cityViewport) {
                    const progressiveBudget = Math.max(8, Math.floor(deepScanApiBudget * 0.5));
                    const progressiveTarget = allPlaces.length + DEEP_PAGE_SIZE + 20; // Aim for at least one more page

                    const progressiveFill = await fillDeepCacheToTarget({
                        city,
                        normalizedCity,
                        normalizedKeyword,
                        keyword,
                        cityViewport,
                        billingUserId: userId,
                        billingTier: tier,
                        baseGridSize: gridSize,
                        recursiveGridSize,
                        maxPagesPerGrid,
                        maxDepth,
                        pageSize: DEEP_PAGE_SIZE,
                        listCacheKey,
                        listDataCacheKey,
                        ttlSeconds: DEEP_SEARCH_CACHE_TTL_SECONDS,
                        targetCount: progressiveTarget,
                        apiCallBudget: progressiveBudget,
                        geoContext: flags.geoContext,
                    });
                    apiCallsUsed += progressiveFill.apiCallsUsed;
                    didProgressiveSearch = progressiveFill.apiCallsUsed > 0;

                    // Re-read updated cache
                    const updatedRaw = await redis.get(listDataCacheKey);
                    const updatedParsed = safeJsonParse<any>(updatedRaw);
                    allPlaces = Array.isArray(updatedParsed) ? updatedParsed : (updatedParsed?.places || []);
                }
            }
        }

        // Now paginate from the (possibly expanded) cache
        const finalStart = Math.min(startIndex, allPlaces.length);
        limitedPlaces = allPlaces.slice(finalStart, finalStart + DEEP_PAGE_SIZE);

        if (limitedPlaces.length === 0) {
            // Try fallback to DB via IDs
            const redisIds = safeJsonParse<string[]>(allIdsParam) || [];
            const allIds = Array.isArray(deepIndexedIds) && deepIndexedIds.length > 0 ? deepIndexedIds : redisIds;
            if (allIds.length > 0) {
                const idStart = Math.min(startIndex, allIds.length);
                const sliceIds = allIds.slice(idStart, idStart + DEEP_PAGE_SIZE);
                if (sliceIds.length > 0) {
                    const placesFromDb = await prisma.place.findMany({
                        where: { googleId: { in: sliceIds } }
                    });
                    limitedPlaces = placesFromDb.map(p => ({
                        place_id: p.googleId,
                        name: p.name,
                        formatted_address: p.address,
                        formatted_phone_number: p.phone || (Array.isArray(p.phones) && p.phones.length > 0 ? p.phones[0] : undefined),
                        rating: p.rating,
                        user_ratings_total: p.userRatingsTotal,
                        photos: [],
                        geometry: { location: { lat: p.latitude, lng: p.longitude } },
                        location: (p.latitude && p.longitude) ? { latitude: p.latitude, longitude: p.longitude } : undefined,
                        website: p.website,
                        types: p.types,
                    }));
                    const nextStart = idStart + DEEP_PAGE_SIZE;
                    if (nextStart < allIds.length) nextToken = `deep:${nextStart}`;
                }
            }

            if (limitedPlaces.length === 0) {
                return { places: [], nextPageToken: undefined, effectiveSource, chargedCredits: 0, apiCallsUsed: 0 };
            }
        } else {
            const nextStart = finalStart + limitedPlaces.length;
            // Check if deep state is still active → always offer "load more"
            nextToken = await resolveDeepContinuationToken({
                normalizedCity,
                normalizedKeyword,
                nextStart,
                cachedCount: allPlaces.length,
            });
        }

        enrichedPlaces = await persistAndPublish(limitedPlaces);

        // --- BILLING TRANSACTION (deep pagination) ---
        const actualPageCost = getSearchPageCreditCost();

        // Even in external_batch mode, verify the user still has credits
        if (isExternalBatch) {
            const freshUser = await prisma.user.findUnique({ where: { id: userId }, select: { credits: true } });
            if (!freshUser || freshUser.credits < actualPageCost) {
                throw createInsufficientCreditsError(actualPageCost);
            }
        }

        if (!isExternalBatch) {
            await withTenantTransaction(userId, async (tx: any) => {
                const updated = await tx.user.updateMany({
                    where: { id: userId, credits: { gte: actualPageCost } },
                    data: { credits: { decrement: actualPageCost } }
                });
                if (updated.count === 0) throw new Error("Yetersiz bakiye.");

                await tx.creditTransaction.create({
                    data: {
                        userId,
                        amount: -actualPageCost,
                        type: didProgressiveSearch ? "DEEP_PAGE_LOAD" : "PAGE_LOAD",
                        description: didProgressiveSearch
                            ? `"${keyword}" için ${city} ek derin arama`
                            : `"${keyword}" için ${city} derin sayfa yüklemesi`,
                        metadata: {
                            city: normalizedCity,
                            keyword: normalizedKeyword,
                            deepSearch: true,
                            progressive: didProgressiveSearch,
                            source: effectiveSource,
                            requestedSource,
                            effectiveSource,
                            chargedCredits: actualPageCost,
                            pageToken: initialPageToken,
                            startIndex,
                            resultCount: enrichedPlaces.length,
                            apiCallsUsed,
                            idempotencyKeyHash,
                            timestamp: new Date().toISOString()
                        }
                    }
                });
            });
        }
        chargedCredits = actualPageCost;

        const finalResult = { places: enrichedPlaces, nextPageToken: nextToken, effectiveSource, chargedCredits, apiCallsUsed };
        const cacheResult = { places: enrichedPlaces.map(stripPlaceForCache), nextPageToken: nextToken };
        await Promise.all([
            redis.set(cacheKey, JSON.stringify(cacheResult), "EX", SEARCH_CACHE_TTL_SECONDS),
            prisma.searchCache.upsert({
                where: { queryKey: cacheKey },
                update: { results: cacheResult as any, expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_SECONDS * 1000) },
                create: { queryKey: cacheKey, results: cacheResult as any, expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_SECONDS * 1000) }
            })
        ]);

        return finalResult;
    }
    // B. Handle New Search (Standard or Deep)
    else if (!initialPageToken) {
        let allPlaces: any[] = [];

        // Check for "hybrid" mode or deep search fallback
        if (deepSearch) {
            // If a global deep-cache already exists for this query, use it directly.
            // This avoids doing an extra "city viewport probe" call per user, which adds up quickly.
            const rawGlobal = await redis.get(listDataCacheKey);
            const parsedGlobal = safeJsonParse<any>(rawGlobal);
            if (parsedGlobal) {
                allPlaces = Array.isArray(parsedGlobal) ? parsedGlobal : (parsedGlobal?.places || []);
            }

            // Redis deep cache expired → re-hydrate from DB via DeepQueryIndex
            if (allPlaces.length === 0 && DEEP_INDEX_READ_ENABLED) {
                const indexedPlaceIds = await readDeepQueryIndex({ normalizedCity, normalizedKeyword });
                if (indexedPlaceIds && indexedPlaceIds.length > 0) {
                    const dbPlaces = await prisma.place.findMany({
                        where: { googleId: { in: indexedPlaceIds.slice(0, 2000) } },
                        select: {
                            googleId: true, name: true, address: true, phone: true,
                            website: true, rating: true, userRatingsTotal: true,
                            latitude: true, longitude: true, types: true,
                        },
                    });
                    if (dbPlaces.length > 0) {
                        allPlaces = dbPlaces.map((p) => ({
                            place_id: p.googleId,
                            name: p.name,
                            formatted_address: p.address,
                            formatted_phone_number: p.phone,
                            website: p.website,
                            rating: p.rating,
                            user_ratings_total: p.userRatingsTotal,
                            location: p.latitude && p.longitude
                                ? { latitude: p.latitude, longitude: p.longitude }
                                : undefined,
                            types: Array.isArray(p.types) ? p.types : [],
                        }));
                        // Re-warm Redis so subsequent requests hit fast path
                        await redis.set(
                            listDataCacheKey,
                            JSON.stringify({ places: allPlaces }),
                            "EX",
                            DEEP_SEARCH_CACHE_TTL_SECONDS,
                        ).catch(() => { });
                        debugSearchLog(`[Deep Search] Re-hydrated ${dbPlaces.length} places from DB for ${normalizedCity}:${normalizedKeyword}`);
                    }
                }
            }

            if (allPlaces.length > 0) {
                const allIds = allPlaces.map((p: any) => p?.place_id).filter((id: unknown): id is string => typeof id === "string");
                if (allIds.length > 0) {
                    await upsertDeepQueryIndex({
                        normalizedCity,
                        normalizedKeyword,
                        placeIds: allIds,
                        count: allIds.length,
                        ttlSeconds: DEEP_SEARCH_CACHE_TTL_SECONDS,
                    });
                }
                // No need to call Google again; cache hit!
                cacheHit = true;
                deepResultPoolCount = allPlaces.length;
                if (await shouldChargeCacheHit(userId, listDataCacheKey)) {
                    requiredCredits = METERING_CONFIG.CACHE_HIT_COST;
                    chargedCredits = requiredCredits;
                } else {
                    requiredCredits = 0; // Grace period or already charged
                    chargedCredits = 0;
                }
            } else {
                if (forceDeepCacheOnly) {
                    throw new Error("Sistem koruma modunda: derin arama geçici olarak yalnızca önbellekten servis ediliyor.");
                }
                // 1. Resolve viewport with global city cache to avoid repeated probe calls across keywords/users.
                const cityViewportResult = await resolveCityViewport({
                    city,
                    normalizedCity,
                    userId,
                    tier,
                    geoContext: flags.geoContext,
                });
                const cityViewport = cityViewportResult.viewport;
                apiCallsUsed += cityViewportResult.apiCallsUsed;

                if (!cityViewport || (cityViewport.northeast.lat === 0 && cityViewport.northeast.lng === 0)) {
                    debugSearchLog("Deep Search fallback: No viewport found for city.");
                    const result = await googlePlacesGateway.searchText(`${keyword} in ${city}`, {
                        billing: { userId, tier },
                        fieldProfile,
                        ...googleLocale,
                    });
                    apiCallsUsed += 1;
                    allPlaces = result.places;
                    // Persist & Publish Fallback Batch
                    const persistedBatch = await persistAndPublish(allPlaces);
                    enrichedPlaces.push(...persistedBatch);
                } else {
                    // Optional hybrid mode via explicit flag and legacy "scrape:" prefix.
                    if (useMapScraper) {
                        try {
                            const cleanKeyword = stripLegacyScrapePrefix(keyword);
                            debugSearchLog(`[Search] HYBRID MODE: Scraping for "${cleanKeyword}" in ${city}...`);
                            const { scraperGateway } = await import('@/lib/gateway/scraper-gateway');
                            const scrapedPlaces = await scraperGateway.scanRegion(`${cleanKeyword} in ${city}`, cityViewport);

                            if (scrapedPlaces.length > 0) {
                                allPlaces = scrapedPlaces.map(p => ({
                                    place_id: p.googleId || `scrape:${shortHash(p.name + p.latitude)}`,
                                    name: p.name,
                                    formatted_address: p.address,
                                    rating: p.rating,
                                    user_ratings_total: p.userRatingsTotal,
                                    formatted_phone_number: p.phone,
                                    website: p.website,
                                    photos: [],
                                    icon: p.imgUrl,
                                    geometry: { location: { lat: p.latitude, lng: p.longitude } },
                                    location: { latitude: p.latitude, longitude: p.longitude },
                                    types: p.types
                                }));

                                const persistedBatch = await persistAndPublish(allPlaces);
                                enrichedPlaces.push(...persistedBatch);
                            }
                        } catch (e) {
                            console.error("[Search] Scraper failed, falling back to API:", e);
                        }
                    }

                    // API deep search should be incremental: do not pre-scan the whole city.
                    if (allPlaces.length === 0) {
                        // Prefill multiple pages up-front to keep "Load more" cheap (cache-only).
                        // This avoids re-triggering external API calls on every pagination click.
                        const prefillMaxResults = Math.max(DEEP_PAGE_SIZE, deepProfile.prefillMaxResults);
                        const basePrefillTargetCount = Math.min(
                            prefillMaxResults,
                            DEEP_PAGE_SIZE * Math.max(1, deepProfile.prefillPages)
                        );
                        const tierBudget = Math.max(1, Math.floor(deepScanApiBudget || 1));
                        const adaptiveApiBudget = adaptDeepPrefillBudget({
                            normalizedKeyword,
                            tierBudget,
                            heatScore: Number(queryHeatScore || 0),
                            adaptiveEnabled: DEEP_PREFILL_ADAPTIVE_ENABLED,
                        });
                        const budgetRatio = tierBudget > 0 ? adaptiveApiBudget / tierBudget : 1;
                        const prefillTargetCount = Math.max(
                            DEEP_PAGE_SIZE,
                            Math.floor(basePrefillTargetCount * budgetRatio)
                        );

                        deepFillSummary = await fillDeepCacheToTarget({
                            city, // Pass raw city
                            normalizedCity,
                            normalizedKeyword,
                            keyword,
                            cityViewport,
                            billingUserId: userId,
                            billingTier: tier,
                            baseGridSize: gridSize,
                            recursiveGridSize,
                            maxPagesPerGrid,
                            maxDepth,
                            pageSize: DEEP_PAGE_SIZE,
                            listCacheKey,
                            listDataCacheKey,
                            ttlSeconds: DEEP_SEARCH_CACHE_TTL_SECONDS,
                            targetCount: prefillTargetCount,
                            apiCallBudget: adaptiveApiBudget,
                            geoContext: flags.geoContext,
                        });
                        apiCallsUsed += deepFillSummary.apiCallsUsed;

                        const raw = await redis.get(listDataCacheKey);
                        const parsed = safeJsonParse<any>(raw);
                        allPlaces = Array.isArray(parsed) ? parsed : (parsed?.places || []);
                    }
                }
            }
            deepResultPoolCount = allPlaces.length;

            // Limit for First Page Return
            limitedPlaces = allPlaces.slice(0, DEEP_PAGE_SIZE);
            nextToken = await resolveDeepContinuationToken({
                normalizedCity,
                normalizedKeyword,
                nextStart: limitedPlaces.length,
                cachedCount: allPlaces.length,
            });

            // Persist & Publish THE FIRST PAGE immediately (or all?)
            // If we persist ALL, it might be slow.
            // Let's persist the cached page (limitedPlaces) so user sees them.
            // What about the rest? They stay in Redis ID list but not in DB?
            // "Lead" creation usually happens when viewed?
            // If we want "Deep Search" to populate DB with 1000 leads instantly, that's heavy.
            // Usual pattern: Only persist what we show/return.
            // So we persist `limitedPlaces`.

            if (enrichedPlaces.length === 0) {
                const batch = await persistAndPublish(limitedPlaces);
                enrichedPlaces = batch;
            }

        } else {
            // Standard Search Logic
            const query = `${keyword} in ${city}`;
            debugSearchLog(`[Search] Executing query: "${query}"`);

            let fetchCount = 0;
            const MAX_FETCHES = Math.ceil(STANDARD_PAGE_SIZE / 20) + 1;
            let currentToken = undefined;

            while (fetchCount < MAX_FETCHES && allPlaces.length < STANDARD_PAGE_SIZE) {
                const result = await googlePlacesGateway.searchText(query, {
                    pageToken: currentToken,
                    billing: { userId, tier },
                    fieldProfile,
                    ...googleLocale,
                });
                apiCallsUsed += 1;
                let newPlaces = result.places;

                // --- STRICT FILTERING ---
                const originalCount = newPlaces.length;
                newPlaces = filterPlacesByLocation(newPlaces, city);
                if (originalCount > newPlaces.length) {
                    debugSearchLog(`[Search-Filter] Filtered ${originalCount - newPlaces.length} places not in ${city}`);
                }


                // Incremental Publish!
                if (newPlaces.length > 0) {
                    const batch = await persistAndPublish(newPlaces);
                    enrichedPlaces.push(...batch); // Collect for final return/cache
                }

                allPlaces = [...allPlaces, ...newPlaces];
                currentToken = result.nextPageToken;
                fetchCount++;
                if (!currentToken) break;
            }

            limitedPlaces = allPlaces.slice(0, STANDARD_PAGE_SIZE); // We might have fetched slightly more
            // Re-slice enrichedPlaces to match STANDARD_PAGE_SIZE if needed, though collecting all is fine for cache
            enrichedPlaces = enrichedPlaces.slice(0, STANDARD_PAGE_SIZE);

            if (!currentToken) {
                // If Google gave no token, we are done.
                // Note: Standard Text Search often limits at 60.
                nextToken = allPlaces.length >= 60 ? "google_limit_reached" : undefined;
            } else {
                nextToken = limitedPlaces.length < allPlaces.length ? "plan_limit_reached" : currentToken;
            }
        }

        // --- BILLING TRANSACTION ---
        const searchDescription = deepSearch
            ? `"${keyword}" için ${city} bölgesinde derin arama`
            : `"${keyword}" için ${city} bölgesinde arama`;

        const safeResultCount = Array.isArray(limitedPlaces)
            ? Math.max(0, Number.isFinite(limitedPlaces.length) ? Math.floor(limitedPlaces.length) : 0)
            : 0;

        const effectiveRequiredCredits = requiredCredits;

        const totalCost = effectiveRequiredCredits;
        let reportId: string | undefined;

        const txResult = isExternalBatch
            ? { history: null as { id: string; city: string; keyword: string } | null }
            : await withTenantTransaction(userId, async (tx: any) => {
                let history: { id: string; city: string; keyword: string } | null = null;
                const updated = await tx.user.updateMany({
                    where: { id: userId, credits: { gte: totalCost } },
                    data: { credits: { decrement: totalCost } }
                });
                if (updated.count === 0) throw new Error("Yetersiz bakiye.");

                await tx.creditTransaction.create({
                    data: {
                        userId,
                        amount: -effectiveRequiredCredits,
                        type: deepSearch && !isPagination ? "DEEP_SEARCH" : (isPagination ? "PAGE_LOAD" : "SEARCH"),
                        description: searchDescription,
                        metadata: {
                            city: normalizedCity,
                            keyword: normalizedKeyword,
                            source: effectiveSource,
                            requestedSource,
                            effectiveSource,
                            chargedCredits: effectiveRequiredCredits,
                            plannedCredits: requiredCredits,
                            resultCount: safeResultCount,
                            deepSearch,
                            deepCoverage: deepSearch
                                ? {
                                    gridSize,
                                    recursiveGridSize,
                                    maxPagesPerGrid,
                                    maxDepth,
                                    apiBudget: deepScanApiBudget,
                                    maxApiCalls: MAX_API_CALLS,
                                    prefillPages: deepProfile.prefillPages,
                                    prefillMaxResults: deepProfile.prefillMaxResults,
                                    deepFillStopReason: deepFillSummary.stopReason,
                                    deepFillApiCallsUsed: deepFillSummary.apiCallsUsed,
                                    deepFillUniqueAdded: deepFillSummary.uniqueAdded,
                                }
                                : undefined,
                            deepPricing: deepCreditQuote
                                ? {
                                    baseCredits: deepCreditQuote.baseCredits,
                                    complexityCredits: deepCreditQuote.complexityCredits,
                                    budgetCredits: deepCreditQuote.budgetCredits,
                                    complexityScore: deepCreditQuote.complexityScore,
                                    baselineComplexityScore: deepCreditQuote.baselineComplexityScore,
                                }
                                : undefined,
                            idempotencyKeyHash,
                            timestamp: new Date().toISOString()
                        }
                    }
                });

                // Only log history for new searches, not pagination
                if (!isPagination) {
                    history = await tx.searchHistory.create({
                        data: {
                            userId,
                            // Store user-facing values (not normalized) for nicer history UX.
                            city: city.trim(),
                            keyword: keyword.trim(),
                            resultCount: deepSearch ? Math.max(safeResultCount, deepResultPoolCount) : safeResultCount
                        },
                        select: {
                            id: true,
                            city: true,
                            keyword: true,
                        },
                    });
                }
                return { history };
            });
        chargedCredits = effectiveRequiredCredits;
        const createdHistory = txResult?.history || null;

        if (createdHistory) {
            try {
                const snapshot = buildSearchReportSnapshotV1({
                    city: createdHistory.city,
                    keyword: createdHistory.keyword,
                    results: enrichedPlaces || [],
                });
                try {
                    const report = await withTenantTransaction(userId, async (tx: any) =>
                        tx.searchReport.upsert({
                            where: { searchHistoryId: createdHistory.id },
                            update: {
                                status: "READY",
                                reportVersion: 1,
                                snapshot: snapshot as any,
                                errorReason: null,
                            },
                            create: {
                                userId,
                                searchHistoryId: createdHistory.id,
                                status: "READY",
                                reportVersion: 1,
                                snapshot: snapshot as any,
                            },
                            select: { id: true },
                        })
                    );
                    reportId = report.id;
                } catch (error) {
                    if (!isMissingSearchReportTableError(error)) {
                        throw error;
                    }
                    logSearchReportFallback("searchPlaces.createReadyReport", userId, error);
                }
            } catch (error) {
                const reason = error instanceof Error ? error.message : "Rapor snapshot oluşturulamadı.";
                try {
                    const report = await withTenantTransaction(userId, async (tx: any) =>
                        tx.searchReport.upsert({
                            where: { searchHistoryId: createdHistory.id },
                            update: {
                                status: "FAILED",
                                reportVersion: 1,
                                snapshot: Prisma.JsonNull,
                                errorReason: reason.slice(0, 500),
                            },
                            create: {
                                userId,
                                searchHistoryId: createdHistory.id,
                                status: "FAILED",
                                reportVersion: 1,
                                snapshot: Prisma.JsonNull,
                                errorReason: reason.slice(0, 500),
                            },
                            select: { id: true },
                        })
                    );
                    reportId = report.id;
                } catch (upsertError) {
                    if (!isMissingSearchReportTableError(upsertError)) {
                        throw upsertError;
                    }
                    logSearchReportFallback("searchPlaces.createFailedReport", userId, upsertError);
                }
            }
        }

        const finalResult = {
            places: enrichedPlaces,
            nextPageToken: nextToken,
            effectiveSource,
            chargedCredits,
            historyId: createdHistory?.id,
            reportId,
            apiCallsUsed,
        };
        const cacheResult = { places: enrichedPlaces.map(stripPlaceForCache), nextPageToken: nextToken };
        await Promise.all([
            redis.set(cacheKey, JSON.stringify(cacheResult), "EX", SEARCH_CACHE_TTL_SECONDS),
            prisma.searchCache.upsert({
                where: { queryKey: cacheKey },
                update: { results: cacheResult as any, expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_SECONDS * 1000) },
                create: { queryKey: cacheKey, results: cacheResult as any, expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_SECONDS * 1000) }
            })
        ]);

        return finalResult;
    }
    // C. Handle Google Token Pagination (Legacy/Standard)
    else {
        // Existing Logic for standard paging
        const query = `${keyword} in ${city}`;
        const result = await googlePlacesGateway.searchText(query, {
            pageToken: initialPageToken,
            billing: { userId, tier },
            fieldProfile,
            ...googleLocale,
        });
        apiCallsUsed += 1;
        limitedPlaces = result.places; // Google returns 20
        nextToken = result.nextPageToken;

        if (!isExternalBatch) {
            await withTenantTransaction(userId, async (tx: any) => {
                const updated = await tx.user.updateMany({
                    where: { id: userId, credits: { gte: requiredCredits } },
                    data: { credits: { decrement: requiredCredits } }
                });
                if (updated.count === 0) throw new Error("Yetersiz bakiye.");
                await tx.creditTransaction.create({
                    data: {
                        userId,
                        amount: -requiredCredits,
                        type: "PAGE_LOAD",
                        description: `"${keyword}" araması sayfa yüklemesi`,
                        metadata: {
                            city: normalizedCity,
                            keyword: normalizedKeyword,
                            source: effectiveSource,
                            requestedSource,
                            effectiveSource,
                            chargedCredits: requiredCredits,
                            pageToken: initialPageToken,
                            idempotencyKeyHash,
                            timestamp: new Date().toISOString()
                        }
                    }
                });
            });
        }
        chargedCredits = requiredCredits;

        // Persist & Publish
        enrichedPlaces = await persistAndPublish(limitedPlaces);

        const finalResult = { places: enrichedPlaces, nextPageToken: nextToken, effectiveSource, chargedCredits, apiCallsUsed };
        const cacheResult = { places: enrichedPlaces.map(stripPlaceForCache), nextPageToken: nextToken };
        await Promise.all([
            redis.set(cacheKey, JSON.stringify(cacheResult), "EX", SEARCH_CACHE_TTL_SECONDS),
            prisma.searchCache.upsert({
                where: { queryKey: cacheKey },
                update: { results: cacheResult as any, expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_SECONDS * 1000) },
                create: { queryKey: cacheKey, results: cacheResult as any, expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_SECONDS * 1000) }
            })
        ]);

        return finalResult;
    }
}

export async function searchPlacesInternal(
    city: string,
    keyword: string,
    apiKey?: string,
    initialPageToken?: string,
    userId?: string,
    deepSearch: boolean = false,
    jobId?: string,
    source: SearchSource = "default",
    flags: SearchFlags = {},
    runtimeOptions: SearchRuntimeOptions = {}
) {
    const normalizedCity = normalizeSearchInput(city);
    const normalizedKeyword = normalizeSearchInput(keyword);
    const effectiveUserId = userId || "default-user";
    const requestFieldProfile = resolveSearchFieldProfile();
    await recordSearchRequestMetric().catch(() => { });

    if (!normalizedCity || !normalizedKeyword) {
        throw new Error("Şehir ve anahtar kelime zorunludur.");
    }

    debugSearchLog(`[DEBUG] searchPlaces called for city: ${normalizedCity}, keyword: ${normalizedKeyword}, deepSearch: ${deepSearch}`);

    const cacheKey = buildSearchCacheKey({
        userId: effectiveUserId,
        normalizedCity,
        normalizedKeyword,
        deepSearch,
        initialPageToken,
    });
    const negativeKey = negativeSearchCacheKey(normalizedCity, normalizedKeyword);
    const lockKey = `lock:${cacheKey}`;

    if (NEGATIVE_CACHE_ENABLED && !initialPageToken) {
        const negativeCached = await redis.get(negativeKey);
        if (negativeCached === "1") {
            await recordSearchApiCallsForRequest({ apiCalls: 0, fieldProfile: requestFieldProfile }).catch(() => { });
            return { places: [], nextPageToken: undefined };
        }
    }

    // 1) Redis cache (Global)
    const cachedResults = await redis.get(cacheKey);
    if (cachedResults) {
        const parsed = stripJobId(JSON.parse(cachedResults)) as any;
        if (shouldTreatAsStaleEmptyCache(parsed, initialPageToken)) {
            await redis.del(cacheKey).catch(() => { });
        } else {
            parsed.places = await hydratePlacesForUser(effectiveUserId, parsed.places || []);
            debugSearchLog(`[Search] Global Redis Cache Hit: ${cacheKey}`);
            await recordSearchCacheHitMetric("redis").catch(() => { });
            await recordSearchApiCallsForRequest({ apiCalls: 0, fieldProfile: requestFieldProfile }).catch(() => { });
            return markCacheHit(parsed);
        }
    }

    // 2) Legacy Redis cache (User-specific fallback)
    const mode = deepSearch || initialPageToken?.startsWith("deep:") ? "deep" : "std";
    const legacyKey = `search:${effectiveUserId}:${normalizedCity}:${normalizedKeyword}:${mode}:${initialPageToken || "p1"}`;
    const legacyCached = await redis.get(legacyKey);
    if (legacyCached) {
        const parsed = stripJobId(JSON.parse(legacyCached)) as any;
        if (shouldTreatAsStaleEmptyCache(parsed, initialPageToken)) {
            await redis.del(legacyKey).catch(() => { });
        } else {
            parsed.places = await hydratePlacesForUser(effectiveUserId, parsed.places || []);
            debugSearchLog(`[Search] Legacy Redis Cache Hit: ${legacyKey}`);
            await recordSearchCacheHitMetric("legacy").catch(() => { });
            await recordSearchApiCallsForRequest({ apiCalls: 0, fieldProfile: requestFieldProfile }).catch(() => { });
            return markCacheHit(parsed);
        }
    }

    // 3) DB cache (Global fallback)
    const dbCache = await prisma.searchCache.findUnique({
        where: { queryKey: cacheKey }
    });

    if (dbCache && dbCache.expiresAt > new Date()) {
        const safe = stripJobId(dbCache.results as any);
        if (!shouldTreatAsStaleEmptyCache(safe, initialPageToken)) {
            const ttlSeconds = Math.max(1, Math.floor((dbCache.expiresAt.getTime() - Date.now()) / 1000));
            await redis.set(cacheKey, JSON.stringify(safe), "EX", ttlSeconds);
            const parsed = safe as any;
            parsed.places = await hydratePlacesForUser(effectiveUserId, parsed.places || []);
            debugSearchLog(`[Search] Global DB Cache Hit: ${cacheKey}`);
            await recordSearchCacheHitMetric("db").catch(() => { });
            await recordSearchApiCallsForRequest({ apiCalls: 0, fieldProfile: requestFieldProfile }).catch(() => { });
            return markCacheHit(parsed);
        }
    }

    // 4) DB cache (Legacy fallback)
    const legacyDbCache = await prisma.searchCache.findUnique({
        where: { queryKey: legacyKey }
    });
    if (legacyDbCache && legacyDbCache.expiresAt > new Date()) {
        const safe = stripJobId(legacyDbCache.results as any);
        if (!shouldTreatAsStaleEmptyCache(safe, initialPageToken)) {
            const parsed = safe as any;
            parsed.places = await hydratePlacesForUser(effectiveUserId, parsed.places || []);
            debugSearchLog(`[Search] Legacy DB Cache Hit: ${legacyKey}`);
            await recordSearchCacheHitMetric("legacy").catch(() => { });
            await recordSearchApiCallsForRequest({ apiCalls: 0, fieldProfile: requestFieldProfile }).catch(() => { });
            return markCacheHit(parsed);
        }
    }

    const runtimeGuard = await evaluateRuntimeTamperGuard({
        provider: (process.env.SCRAPER_PROVIDER || "legacy").trim().toLowerCase(),
        failClose: process.env.RUNTIME_TAMPER_FAIL_CLOSE === "true",
    }).catch(() => ({ mode: "normal" as const }));

    if (runtimeGuard.mode === "blocked") {
        const error = new Error("Arama servisi geçici koruma modunda. Lütfen kısa süre sonra tekrar deneyin.");
        (error as any).statusCode = 503;
        throw error;
    }

    const effectiveRuntimeOptions: SearchRuntimeOptions =
        runtimeGuard.mode === "cache_only"
            ? {
                ...runtimeOptions,
                forceDeepCacheOnly: true,
                runtimeGuardReason: runtimeGuard.reason,
            }
            : runtimeOptions;

    let lockToken: string | null = null;
    try {
        lockToken = await acquireLock(lockKey, LOCK_TTL_MS);
        if (!lockToken) {
            const cachedFromWait = await waitForValue(cacheKey, WAIT_FOR_CACHE_MS, WAIT_POLL_MS);
            if (cachedFromWait) {
                const parsed = stripJobId(JSON.parse(cachedFromWait)) as any;
                if (shouldTreatAsStaleEmptyCache(parsed, initialPageToken)) {
                    await redis.del(cacheKey).catch(() => { });
                } else {
                    parsed.places = await hydratePlacesForUser(effectiveUserId, parsed.places || []);
                    await recordSearchCacheHitMetric("redis").catch(() => { });
                    await recordSearchApiCallsForRequest({ apiCalls: 0, fieldProfile: requestFieldProfile }).catch(() => { });
                    return markCacheHit(parsed);
                }
            }
            lockToken = await acquireLock(lockKey, LOCK_TTL_MS);
            if (!lockToken) throw new Error("Sistem şu an bu aramayı gerçekleştiriyor.");
        }

        const result = await executeSearchCore(
            city,
            keyword,
            effectiveUserId,
            initialPageToken,
            deepSearch,
            jobId,
            source,
            flags,
            effectiveRuntimeOptions
        );
        await recordSearchApiCallsForRequest({
            apiCalls: Math.max(0, Math.floor(result.apiCallsUsed || 0)),
            fieldProfile: requestFieldProfile,
        }).catch(() => { });
        if (!initialPageToken && NEGATIVE_CACHE_ENABLED) {
            const count = Array.isArray(result?.places) ? result.places.length : 0;
            if (count === 0) {
                await redis.set(negativeKey, "1", "EX", NEGATIVE_CACHE_TTL_SECONDS).catch(() => { });
            } else {
                await Promise.resolve((redis as any).del?.(negativeKey)).catch(() => { });
            }
        }
        return result;
    } finally {
        if (lockToken) await releaseLock(lockKey, lockToken);
    }
}

// Authenticated wrapper for UI usage (prevents userId spoofing from the client).
export async function searchPlaces(
    city: string,
    keyword: string,
    initialPageToken?: string,
    deepSearch: boolean = false,
    source: SearchSource = "default",
    flags: SearchFlags = {}
) {
    const session = await auth();
    if (!session?.user?.id) {
        throw new Error("Oturum açmanız gerekiyor.");
    }

    const userId = session.user.id;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new Error("Kullanıcı bulunamadı.");
    const minimumRequiredCredits = initialPageToken ? getSearchPageCreditCost() : getSearchCreditCost();
    if ((user.credits ?? 0) < minimumRequiredCredits) {
        throw createInsufficientCreditsError(minimumRequiredCredits);
    }
    const tier = resolveSubscriptionTier(user.subscriptionTier);
    const plan = PLANS[tier] || PLANS.FREE;

    {
        const { ip, userAgent } = await getRequestMeta();
        await logAuditEvent({
            userId,
            action: "SEARCH_REQUEST",
            ip,
            userAgent,
            metadata: {
                city,
                keyword,
                deepSearch,
                source,
                hasPageToken: Boolean(initialPageToken),
                tier,
                useMapScraper: Boolean(flags.useMapScraper),
            },
        });
    }

    // Queue only the heavy "new search" work; pagination should stay inline for snappy UX.
    const useBackgroundWorker =
        Boolean(deepSearch) &&
        !initialPageToken &&
        plan.features.backgroundWorker &&
        process.env.BACKGROUND_WORKER_ENABLED === 'true';

    if (useBackgroundWorker) {
        try {
            const asyncRes = await searchPlacesAsyncInternal(city, keyword, userId, initialPageToken, deepSearch, source, flags);

            if (asyncRes.type === "CACHED") {
                const finalCharged = await settleCacheHitCharge({
                    userId,
                    city,
                    keyword,
                    deepSearch,
                    initialPageToken,
                    source,
                    meteringChannel: "background_worker_cache",
                });

                return {
                    success: true,
                    data: asyncRes.results?.places || [],
                    nextPageToken: asyncRes.results?.nextPageToken,
                    effectiveSource: asyncRes.results?.effectiveSource,
                    chargedCredits: finalCharged,
                    historyId: asyncRes.results?.historyId,
                    reportId: asyncRes.results?.reportId,
                    credits: (user?.credits || 0) - finalCharged,
                };
            }

            {
                const { ip, userAgent } = await getRequestMeta();
                await logAuditEvent({
                    userId,
                    action: "SEARCH_JOB_ENQUEUED",
                    ip,
                    userAgent,
                    metadata: {
                        jobId: asyncRes.jobId,
                        city,
                        keyword,
                        deepSearch,
                        tier,
                        source,
                        useMapScraper: Boolean(flags.useMapScraper),
                    },
                });
            }

            return {
                success: true,
                jobId: asyncRes.jobId,
                message: asyncRes.message || "Arama işlemi arka planda başlatıldı.",
                data: [],
                nextPageToken: undefined,
                effectiveSource: undefined,
                chargedCredits: undefined,
                historyId: undefined,
                reportId: undefined,
                credits: user?.credits || 0,
            };
        } catch (e) {
            console.error("Failed to enqueue job:", e);
            const allowInlineFallback =
                process.env.NODE_ENV !== "production" ||
                process.env.SEARCH_INLINE_FALLBACK_ENABLED === "true";
            if (!allowInlineFallback) {
                throw new Error("Arama servisi şu an yoğun. Lütfen birkaç saniye sonra tekrar deneyin.");
            }
        }
    }

    const res = await searchPlacesInternal(city, keyword, undefined, initialPageToken, userId, deepSearch, undefined, source, flags);

    // searchPlacesInternal bills fresh Google work itself; cache hits are settled here.
    const chargedCredits: number = res?.cacheHit
        ? await settleCacheHitCharge({
            userId,
            city,
            keyword,
            deepSearch,
            initialPageToken,
            source,
            meteringChannel: "dashboard_inline_cache",
        })
        : (res?.chargedCredits ?? 0);

    {
        const { ip, userAgent } = await getRequestMeta();
        await logAuditEvent({
            userId,
            action: "SEARCH_COMPLETED_INLINE",
            ip,
            userAgent,
            metadata: {
                city,
                keyword,
                deepSearch,
                source,
                effectiveSource: res?.effectiveSource || source,
                chargedCredits,
                cacheHit: Boolean(res?.cacheHit),
                hasPageToken: Boolean(initialPageToken),
                useMapScraper: Boolean(flags.useMapScraper),
                resultCount: (res?.places || []).length,
                nextPageToken: res?.nextPageToken || null,
            },
        });
    }

    return {
        success: true,
        data: res.places || [],
        nextPageToken: res.nextPageToken,
        effectiveSource: res.effectiveSource,
        chargedCredits,
        historyId: res.historyId,
        reportId: res.reportId,
        credits: Math.max(0, (user?.credits || 0) - chargedCredits) // approximate, actual balance lives in the DB
    };
}

export async function searchPlacesAsyncInternal(
    city: string,
    keyword: string,
    userId: string = "default-user",
    initialPageToken?: string,
    deepSearch: boolean = false,
    source: SearchSource = "default",
    flags: SearchFlags = {}
) {
    // 1. Validate Input
    const validated = SearchSchema.safeParse({ city, keyword, deepSearch });
    if (!validated.success) {
        throw new Error(validated.error.issues[0].message);
    }

    const { city: validatedCity, keyword: validatedKeyword } = validated.data;
    const normalizedCity = normalizeSearchInput(validatedCity);
    const normalizedKeyword = normalizeSearchInput(validatedKeyword);
    const cacheKey = buildSearchCacheKey({
        userId,
        normalizedCity,
        normalizedKeyword,
        deepSearch,
        initialPageToken,
    });
    const jobLockKey = `lock:job:${cacheKey}`;

    // 2. Check Cache First (Skipped for Deep Search initiation? Or check deep cache?)
    // For simplicity, standard cache check.
    const cachedResults = await redis.get(cacheKey);
    if (cachedResults) {
        const parsed = stripJobId(JSON.parse(cachedResults)) as any;
        if (shouldTreatAsStaleEmptyCache(parsed, initialPageToken)) {
            await redis.del(cacheKey).catch(() => { });
        } else {
            parsed.places = await hydratePlacesForUser(userId, parsed.places || []);
            await recordSearchCacheHitMetric("redis").catch(() => { });
            return { type: "CACHED", results: markCacheHit(parsed) };
        }
    }

    // 3. Thundering Herd Protection:
    // Only one request should trigger a job for a non-cached query
    let lockToken = await acquireLock(jobLockKey, 10000);

    if (!lockToken) {
        // If we can't get the lock, wait a bit and check if a job was created by another process
        for (let i = 0; i < 5; i++) {
            await new Promise(r => setTimeout(r, 300));
            const existingJobId = await redis.get(`active-job:${cacheKey}`);
            if (existingJobId) {
                return { type: "JOB", jobId: existingJobId, message: "Arama zaten devrededir." };
            }
        }
        // If after 1.5s still no job ID, try to acquire lock one last time
        lockToken = await acquireLock(jobLockKey, 10000);
        if (!lockToken) {
            throw new Error("Sistem şu an çok yoğun, lütfen az sonra tekrar deneyin.");
        }
    }

    try {
        // Re-check cache inside lock
        const secondCacheCheck = await redis.get(cacheKey);
        if (secondCacheCheck) {
            const parsed = stripJobId(JSON.parse(secondCacheCheck)) as any;
            if (shouldTreatAsStaleEmptyCache(parsed, initialPageToken)) {
                await redis.del(cacheKey).catch(() => { });
            } else {
                parsed.places = await hydratePlacesForUser(userId, parsed.places || []);
                await recordSearchCacheHitMetric("redis").catch(() => { });
                return { type: "CACHED", results: markCacheHit(parsed) };
            }
        }

        // Double check active-job tracker inside lock too
        const activeJobId = await redis.get(`active-job:${cacheKey}`);
        if (activeJobId) return { type: "JOB", jobId: activeJobId, message: "Arama zaten devrededir." };

        // 4. Add to Queue
        await assertWorkerOnline();
        const jobId = await addSearchJob({
            city: validatedCity,
            keyword: validatedKeyword,
            userId,
            initialPageToken,
            deepSearch,
            source,
            flags,
        });

        // 5. Set status and tracker in Redis
        await redis.set(`job:${jobId}:status`, "pending", "EX", 3600);
        await redis.set(`job:${jobId}:userId`, userId, "EX", 3600);
        await redis.set(`active-job:${cacheKey}`, jobId || "pending", "EX", 60); // Tracker for concurrent requests

        return { type: "JOB", jobId };
    } finally {
        if (lockToken) await releaseLock(jobLockKey, lockToken);
    }
}

export async function searchPlacesAsync(
    city: string,
    keyword: string,
    initialPageToken?: string,
    deepSearch: boolean = false,
    source: SearchSource = "default",
    flags: SearchFlags = {}
) {
    const session = await auth();
    if (!session?.user?.id) {
        throw new Error("Oturum açmanız gerekiyor.");
    }
    return searchPlacesAsyncInternal(city, keyword, session.user.id, initialPageToken, deepSearch, source, flags);
}
