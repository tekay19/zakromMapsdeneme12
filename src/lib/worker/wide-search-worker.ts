import { prisma } from "@/lib/prisma";
import { resolveSubscriptionTier, type SubscriptionTier } from "@/lib/plans";
import { buildCreditMetadata } from "@/lib/billing/search-metering";
import { getSearchCreditCost } from "@/lib/constants/pricing";
import { searchPlacesInternal } from "@/app/actions/search-places";
import type { BatchSearchJobData } from "@/lib/queue/search-queue";
import { expandDistrictCandidates } from "@/lib/search/district-expander";
import {
  buildWideDiscoveryPlan,
  normalizeWideDiscoveryVariants,
} from "@/lib/search/wide-discovery-planner";
import {
  recordSearchBatchCompletedMetric,
  recordSearchBatchFailedMetric,
  recordSearchBatchStartedMetric,
  recordSearchBatchStopReasonMetric,
} from "@/lib/search/metrics";
import {
  writeWideSearchProgress,
  type WideSearchProgress,
  type WideSearchStopReason,
} from "@/lib/queue/wide-search-progress";

const DEFAULT_MAX_DISTRICTS = 8;
const DEFAULT_TARGET_UNIQUE = 250;
const DEFAULT_MAX_VARIANTS = 3;
const DEFAULT_PROGRESS_TTL_SECONDS = 3600;

function resolveCreditCap(tier: SubscriptionTier) {
  if (tier === "BUSINESS") {
    return Math.max(1, Number(process.env.WIDE_DISCOVERY_CREDIT_CAP_BUSINESS || 100));
  }
  if (tier === "PRO") {
    return Math.max(1, Number(process.env.WIDE_DISCOVERY_CREDIT_CAP_PRO || 72));
  }
  return Math.max(1, Number(process.env.WIDE_DISCOVERY_CREDIT_CAP_DEFAULT || 60));
}

function resolveSearchCreditByTier(_tier: SubscriptionTier) {
  return getSearchCreditCost();
}

function toSafeNumber(value: unknown, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function stopReasonFromError(error: unknown): WideSearchStopReason {
  const message = String((error as any)?.message || "").toLowerCase();
  if (message.includes("kredi")) return "credit_cap";
  return "error";
}

export async function runWideSearchJob(args: {
  jobId: string;
  data: BatchSearchJobData;
}) {
  const { jobId, data } = args;
  const startedAtMs = Date.now();
  const ttlSeconds = DEFAULT_PROGRESS_TTL_SECONDS;

  await recordSearchBatchStartedMetric().catch(() => {});

  const user = await prisma.user.findUnique({ where: { id: data.userId } });
  if (!user) {
    throw new Error("Kullanıcı bulunamadı.");
  }

  const tier = resolveSubscriptionTier(user.subscriptionTier);
  if (tier !== "PRO" && tier !== "BUSINESS") {
    throw new Error("Geniş Keşif yalnızca PRO ve BUSINESS planında kullanılabilir.");
  }

  const maxDistricts = toSafeNumber(
    data.batchConfig?.maxDistricts,
    toSafeNumber(process.env.WIDE_DISCOVERY_MAX_DISTRICTS, DEFAULT_MAX_DISTRICTS)
  );
  const targetUnique = toSafeNumber(
    data.batchConfig?.targetUnique,
    toSafeNumber(process.env.WIDE_DISCOVERY_TARGET_UNIQUE, DEFAULT_TARGET_UNIQUE)
  );
  const maxVariants = Math.min(
    DEFAULT_MAX_VARIANTS,
    toSafeNumber(data.batchConfig?.maxVariants, DEFAULT_MAX_VARIANTS)
  );
  const defaultCreditCap = resolveCreditCap(tier);
  const creditCap = Math.max(
    1,
    Math.min(defaultCreditCap, toSafeNumber(data.batchConfig?.creditCap, defaultCreditCap))
  );

  const minimumStartCredits = Math.max(resolveSearchCreditByTier(tier), creditCap);
  if ((user.credits || 0) < minimumStartCredits) {
    throw new Error(`Geniş Keşif için en az ${minimumStartCredits} kredi gerekiyor.`);
  }

  const districts = expandDistrictCandidates({
    geoContext: data.geoContext,
    maxDistricts,
  });
  if (districts.length === 0) {
    throw new Error("Geniş keşif için ilçe listesi üretilemedi.");
  }

  const variants = normalizeWideDiscoveryVariants({
    keyword: data.keyword,
    variants: data.variants,
    maxAdditional: maxVariants,
  });

  const tasks = buildWideDiscoveryPlan({
    districts,
    keyword: data.keyword,
    variants,
    maxAdditionalVariants: maxVariants,
    variantDistrictCount: 2,
  });
  if (tasks.length === 0) {
    throw new Error("Geniş keşif görev planı üretilemedi.");
  }

  const initialProgress: WideSearchProgress = {
    kind: "wide_search",
    districtsTotal: districts.length,
    districtsDone: 0,
    queriesDone: 0,
    uniqueCount: 0,
    consumedCredits: 0,
    creditCap,
    targetUnique,
    startedAtMs,
    updatedAtMs: startedAtMs,
  };
  await writeWideSearchProgress(jobId, initialProgress, ttlSeconds);

  const perQueryMaxCredit = resolveSearchCreditByTier(tier);
  const uniqueByPlaceId = new Map<string, any>();
  const scannedDistrictNames = new Set<string>();
  let consumedCredits = 0;
  let queriesDone = 0;
  let stopReason: WideSearchStopReason | undefined;

  try {
    for (const task of tasks) {
      if (uniqueByPlaceId.size >= targetUnique) {
        stopReason = "target";
        break;
      }
      if (consumedCredits + perQueryMaxCredit > creditCap) {
        stopReason = "credit_cap";
        break;
      }

      // Live credit check — prevent spending beyond actual balance
      const freshUser = await prisma.user.findUnique({ where: { id: data.userId }, select: { credits: true } });
      if (!freshUser || freshUser.credits < perQueryMaxCredit) {
        stopReason = "credit_cap";
        break;
      }

      const subResult = await searchPlacesInternal(
        task.city,
        task.keyword,
        undefined,
        undefined,
        data.userId,
        true,
        jobId,
        data.source || "explore",
        data.flags || {},
        { billingMode: "external_batch" }
      );

      const places = Array.isArray(subResult?.places) ? subResult.places : [];
      for (const place of places) {
        const placeId = String((place as any)?.place_id || "").trim();
        if (!placeId || uniqueByPlaceId.has(placeId)) continue;
        uniqueByPlaceId.set(placeId, place);
      }

      consumedCredits += Math.max(0, Math.floor(Number(subResult?.chargedCredits || 0)));
      queriesDone += 1;
      scannedDistrictNames.add(task.district.cityName.toLocaleLowerCase("tr-TR"));

      const progress: WideSearchProgress = {
        kind: "wide_search",
        districtsTotal: districts.length,
        districtsDone: scannedDistrictNames.size,
        queriesDone,
        uniqueCount: uniqueByPlaceId.size,
        consumedCredits: Math.min(consumedCredits, creditCap),
        creditCap,
        targetUnique,
        startedAtMs,
        updatedAtMs: Date.now(),
      };
      await writeWideSearchProgress(jobId, progress, ttlSeconds);

      if (uniqueByPlaceId.size >= targetUnique) {
        stopReason = "target";
        break;
      }
      if (consumedCredits >= creditCap) {
        stopReason = "credit_cap";
        break;
      }
    }

    if (!stopReason) stopReason = "exhausted";

    const finalConsumedCredits = Math.max(0, Math.min(creditCap, Math.floor(consumedCredits)));
    if (finalConsumedCredits > 0) {
      await prisma.$transaction(async (tx: any) => {
        const updated = await tx.user.updateMany({
          where: { id: data.userId, credits: { gte: finalConsumedCredits } },
          data: { credits: { decrement: finalConsumedCredits } },
        });
        if (updated.count === 0) {
          throw new Error("Yetersiz bakiye. Geniş keşif ücretlendirilemedi.");
        }

        await tx.creditTransaction.create({
          data: {
            userId: data.userId,
            amount: -finalConsumedCredits,
            type: "SEARCH",
            description: `"${data.keyword}" için geniş keşif`,
            metadata: buildCreditMetadata({
              action: "SEARCH_INIT",
              city: data.city,
              keyword: data.keyword,
              chargedCredits: finalConsumedCredits,
              batchId: jobId,
              districtsScanned: scannedDistrictNames.size,
              variantsUsed: variants,
              uniqueCount: uniqueByPlaceId.size,
              stopReason,
              source: data.source || "explore",
            }),
          },
        });
      });
    }

    const limitedPlaces = Array.from(uniqueByPlaceId.values()).slice(0, targetUnique);
    await writeWideSearchProgress(
      jobId,
      {
        kind: "wide_search",
        districtsTotal: districts.length,
        districtsDone: scannedDistrictNames.size,
        queriesDone,
        uniqueCount: uniqueByPlaceId.size,
        consumedCredits: finalConsumedCredits,
        creditCap,
        targetUnique,
        startedAtMs,
        updatedAtMs: Date.now(),
        stopReason,
      },
      ttlSeconds
    );

    await recordSearchBatchCompletedMetric({
      districtsScanned: scannedDistrictNames.size,
      uniquePlaces: uniqueByPlaceId.size,
      creditsSpent: finalConsumedCredits,
    }).catch(() => {});
    await recordSearchBatchStopReasonMetric(stopReason).catch(() => {});

    return {
      places: limitedPlaces,
      nextPageToken: undefined,
      effectiveSource: data.source || "explore",
      chargedCredits: finalConsumedCredits,
      batchSummary: {
        districtsScanned: scannedDistrictNames.size,
        variantsUsed: variants,
        stopReason,
        uniqueCount: uniqueByPlaceId.size,
        consumedCredits: finalConsumedCredits,
        creditCap,
        targetUnique,
      },
    };
  } catch (error) {
    const reason = stopReasonFromError(error);
    await writeWideSearchProgress(
      jobId,
      {
        kind: "wide_search",
        districtsTotal: districts.length,
        districtsDone: scannedDistrictNames.size,
        queriesDone,
        uniqueCount: uniqueByPlaceId.size,
        consumedCredits: Math.min(consumedCredits, creditCap),
        creditCap,
        targetUnique,
        startedAtMs,
        updatedAtMs: Date.now(),
        stopReason: reason,
      },
      ttlSeconds
    ).catch(() => {});
    await recordSearchBatchFailedMetric().catch(() => {});
    await recordSearchBatchStopReasonMetric("error").catch(() => {});
    throw error;
  }
}
