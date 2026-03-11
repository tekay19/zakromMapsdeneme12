import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { redis } from "../src/lib/redis";
import { resolveSearchHistoryResultCount } from "../src/lib/search/history-count-backfill";

const prisma = new PrismaClient();

async function run() {
  const batchSize = Math.max(1, Math.min(1000, Number(process.env.SEARCH_HISTORY_COUNT_BACKFILL_BATCH || 200)));
  const dryRun = process.env.SEARCH_HISTORY_COUNT_BACKFILL_DRY_RUN === "true";
  const beforePlaceholders = await prisma.searchHistory.count({
    where: { resultCount: { in: [0, 999] } },
  });
  let updated = 0;
  let unresolved = 0;
  let skipped = 0;
  const unresolvedIds: string[] = [];

  while (true) {
    const rows = await prisma.searchHistory.findMany({
      where: { resultCount: { in: [0, 999] } },
      orderBy: { createdAt: "asc" },
      take: batchSize,
      select: {
        id: true,
        userId: true,
        city: true,
        keyword: true,
        resultCount: true,
      },
    });

    if (rows.length === 0) break;

    for (const row of rows) {
      try {
        const resolved = await resolveSearchHistoryResultCount(row, {
          redisGet: async (key) => redis.get(key),
          findSearchCacheByKey: async (key) =>
            prisma.searchCache.findUnique({
              where: { queryKey: key },
              select: { results: true, expiresAt: true },
            }),
          findDeepQueryIndexByKey: async (key) =>
            (prisma as any).deepQueryIndex?.findUnique?.({
              where: { queryKey: key },
              select: { placeIds: true, expiresAt: true },
            }) || null,
          findSearchReportSnapshotByHistoryId: async (historyId) => {
            const report = await prisma.searchReport.findUnique({
              where: { searchHistoryId: historyId },
              select: { snapshot: true },
            });
            return report?.snapshot ?? null;
          },
        });

        if (!resolved.count) {
          unresolved += 1;
          unresolvedIds.push(row.id);
          continue;
        }

        if (resolved.count <= 0) {
          skipped += 1;
          continue;
        }

        if (!dryRun) {
          await prisma.searchHistory.update({
            where: { id: row.id },
            data: { resultCount: resolved.count },
          });
          updated += 1;
        }
      } catch (error) {
        skipped += 1;
        console.error("[BackfillSearchHistoryCounts] Failed row", row.id, error);
      }
    }
  }

  const afterPlaceholders = await prisma.searchHistory.count({
    where: { resultCount: { in: [0, 999] } },
  });

  console.log(`[BackfillSearchHistoryCounts] updated=${updated}`);
  console.log(`[BackfillSearchHistoryCounts] unresolved=${unresolved}`);
  console.log(`[BackfillSearchHistoryCounts] skipped=${skipped}`);
  console.log(`[BackfillSearchHistoryCounts] dryRun=${dryRun}`);
  console.log(`[BackfillSearchHistoryCounts] placeholders_before=${beforePlaceholders}`);
  console.log(`[BackfillSearchHistoryCounts] placeholders_after=${afterPlaceholders}`);
  if (unresolvedIds.length > 0) {
    console.log(`[BackfillSearchHistoryCounts] unresolved_ids_sample=${unresolvedIds.slice(0, 20).join(",")}`);
  }
}

run()
  .catch((error) => {
    console.error("[BackfillSearchHistoryCounts] fatal error", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });
