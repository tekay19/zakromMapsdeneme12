import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { redis } from "../src/lib/redis";
import { buildSearchReportSnapshotV1 } from "../src/lib/analysis/search-report-snapshot";
import { buildGlobalSearchCacheKey, normalizeSearchInput } from "../src/lib/search/cache-key";
import type { PlaceResult } from "../src/lib/types";

const prisma = new PrismaClient();

function extractPlaces(payload: unknown): PlaceResult[] | null {
    if (!payload) return null;
    const parsed = payload as any;
    if (Array.isArray(parsed)) return parsed as PlaceResult[];
    if (Array.isArray(parsed?.places)) return parsed.places as PlaceResult[];
    return null;
}

async function getPlacesForHistory(history: { city: string; keyword: string; userId: string }): Promise<PlaceResult[] | null> {
    const normalizedCity = normalizeSearchInput(history.city);
    const normalizedKeyword = normalizeSearchInput(history.keyword);

    const candidates = Array.from(
        new Set([
            buildGlobalSearchCacheKey({ normalizedCity, normalizedKeyword, deepSearch: true }),
            buildGlobalSearchCacheKey({ normalizedCity, normalizedKeyword, deepSearch: false }),
            `search:global:${normalizedCity}:${normalizedKeyword}:deep:p1`,
            `search:global:${normalizedCity}:${normalizedKeyword}:std:p1`,
            `search:${history.userId}:${normalizedCity}:${normalizedKeyword}:deep:p1`,
            `search:${history.userId}:${normalizedCity}:${normalizedKeyword}:std:p1`,
        ])
    );

    for (const key of candidates) {
        const redisValue = await redis.get(key);
        if (redisValue) {
            const parsed = extractPlaces(JSON.parse(redisValue));
            if (parsed) return parsed;
        }

        const dbCache = await prisma.searchCache.findUnique({
            where: { queryKey: key },
            select: { results: true, expiresAt: true },
        });
        if (dbCache && dbCache.expiresAt > new Date()) {
            const parsed = extractPlaces(dbCache.results);
            if (parsed) return parsed;
        }
    }

    return null;
}

async function backfill() {
    const batchSize = Math.min(Math.max(1, Number(process.env.SEARCH_REPORT_BACKFILL_BATCH || 100)), 1000);
    let processed = 0;
    let createdReady = 0;
    let markedExpired = 0;
    let failed = 0;

    while (true) {
        const histories = await prisma.searchHistory.findMany({
            where: { report: null },
            select: {
                id: true,
                userId: true,
                city: true,
                keyword: true,
            },
            orderBy: { createdAt: "asc" },
            take: batchSize,
        });

        if (histories.length === 0) break;

        for (const history of histories) {
            try {
                const places = await getPlacesForHistory(history);
                if (places) {
                    const snapshot = buildSearchReportSnapshotV1({
                        city: history.city,
                        keyword: history.keyword,
                        results: places,
                    });
                    await prisma.searchReport.upsert({
                        where: { searchHistoryId: history.id },
                        update: {
                            status: "READY",
                            reportVersion: 1,
                            snapshot: snapshot as any,
                            errorReason: null,
                        },
                        create: {
                            userId: history.userId,
                            searchHistoryId: history.id,
                            status: "READY",
                            reportVersion: 1,
                            snapshot: snapshot as any,
                        },
                    });
                    createdReady += 1;
                } else {
                    await prisma.searchReport.upsert({
                        where: { searchHistoryId: history.id },
                        update: {
                            status: "SOURCE_EXPIRED",
                            reportVersion: 1,
                            snapshot: Prisma.JsonNull,
                            errorReason: "Arama cache kaydı bulunamadı veya süresi doldu.",
                        },
                        create: {
                            userId: history.userId,
                            searchHistoryId: history.id,
                            status: "SOURCE_EXPIRED",
                            reportVersion: 1,
                            snapshot: Prisma.JsonNull,
                            errorReason: "Arama cache kaydı bulunamadı veya süresi doldu.",
                        },
                    });
                    markedExpired += 1;
                }
            } catch (error) {
                const reason = error instanceof Error ? error.message.slice(0, 500) : "Bilinmeyen hata";
                await prisma.searchReport.upsert({
                    where: { searchHistoryId: history.id },
                    update: {
                        status: "FAILED",
                        reportVersion: 1,
                        snapshot: Prisma.JsonNull,
                        errorReason: reason,
                    },
                    create: {
                        userId: history.userId,
                        searchHistoryId: history.id,
                        status: "FAILED",
                        reportVersion: 1,
                        snapshot: Prisma.JsonNull,
                        errorReason: reason,
                    },
                });
                failed += 1;
            } finally {
                processed += 1;
            }
        }
    }

    console.log(`[Backfill] Processed: ${processed}`);
    console.log(`[Backfill] READY: ${createdReady}`);
    console.log(`[Backfill] SOURCE_EXPIRED: ${markedExpired}`);
    console.log(`[Backfill] FAILED: ${failed}`);
}

backfill()
    .catch((error) => {
        console.error("[Backfill] Fatal error:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
        redis.disconnect();
    });
