import { redis } from "@/lib/redis";
import { getCreditCost } from "@/lib/constants/pricing";
import type { ScrapeStatus } from "@/lib/scraper/status";

export interface EnrichmentProgress {
  totalTargets: number;
  processed: number;
  completed: number;
  failed: number;
  skipped: number;
  withEmail: number;
  unlocked: number;
  cost: number;
  startedAtMs?: number;
  updatedAtMs?: number;
}

export async function initEnrichmentProgress(
  jobId: string,
  userId: string,
  totalTargets: number,
  unlocked: number,
  cost: number,
  expirySeconds: number = 3600
) {
  const multi = redis.multi();
  const now = Date.now();
  multi.set(`job:${jobId}:userId`, userId);
  multi.expire(`job:${jobId}:userId`, expirySeconds);

  multi.set(`job:${jobId}:status`, "processing");
  multi.expire(`job:${jobId}:status`, expirySeconds);

  multi.hset(
    `enrichment_progress:${jobId}`,
    "totalTargets", totalTargets,
    "processed", 0,
    "completed", 0,
    "failed", 0,
    "skipped", 0,
    "withEmail", 0,
    "unlocked", unlocked,
    "cost", cost,
    "startedAtMs", now,
    "updatedAtMs", now
  );
  multi.expire(`enrichment_progress:${jobId}`, expirySeconds);

  await multi.exec();
}

export async function markEnrichmentProgress(
  jobId: string,
  status: ScrapeStatus | string,
  hasEmail: boolean,
  expirySeconds: number = 3600
): Promise<EnrichmentProgress | null> {
  const multi = redis.multi();
  const now = Date.now();

  multi.hincrby(`enrichment_progress:${jobId}`, "processed", 1);

  if (status === "COMPLETED") {
    multi.hincrby(`enrichment_progress:${jobId}`, "completed", 1);
  } else if (status === "FAILED") {
    multi.hincrby(`enrichment_progress:${jobId}`, "failed", 1);
  } else if (status === "SKIPPED") {
    multi.hincrby(`enrichment_progress:${jobId}`, "skipped", 1);
  }

  if (hasEmail) {
    multi.hincrby(`enrichment_progress:${jobId}`, "withEmail", 1);
  }

  multi.hset(`enrichment_progress:${jobId}`, "updatedAtMs", now);
  multi.expire(`enrichment_progress:${jobId}`, expirySeconds);

  await multi.exec();

  const progress = await readEnrichmentProgress(jobId);

  if (progress) {
    if (progress.processed >= progress.totalTargets) {
      await redis.set(`job:${jobId}:status`, "completed");
      await redis.expire(`job:${jobId}:status`, expirySeconds);
      await redis.publish(`enrich:progress:${jobId}`, JSON.stringify({
        type: "enrichment_complete",
        progress
      }));
    } else {
      await redis.publish(`enrich:progress:${jobId}`, JSON.stringify({
        type: "enrichment_progress",
        progress
      }));
    }
  }

  return progress;
}

export async function readEnrichmentProgress(jobId: string): Promise<EnrichmentProgress | null> {
  const data = await redis.hgetall(`enrichment_progress:${jobId}`);
  if (!data || Object.keys(data).length === 0) return null;

  return {
    totalTargets: Number(data.totalTargets || 0),
    processed: Number(data.processed || 0),
    completed: Number(data.completed || 0),
    failed: Number(data.failed || 0),
    skipped: Number(data.skipped || 0),
    withEmail: Number(data.withEmail || 0),
    unlocked: Number(data.unlocked || 0),
    cost: Number(data.cost || 0),
    startedAtMs: Number(data.startedAtMs || 0),
    updatedAtMs: Number(data.updatedAtMs || 0),
  };
}

export async function setEnrichmentFailed(jobId: string, error: string, expirySeconds: number = 3600) {
  const multi = redis.multi();
  multi.set(`job:${jobId}:status`, "failed");
  multi.expire(`job:${jobId}:status`, expirySeconds);
  multi.set(`job:${jobId}:error`, error);
  multi.expire(`job:${jobId}:error`, expirySeconds);
  await multi.exec();
}

export async function readEnrichmentOwner(jobId: string): Promise<string | null> {
  const val = await redis.get(`job:${jobId}:userId`);
  return val ? String(val) : null;
}

export async function issueTargetRefund(jobId: string, placeId: string): Promise<boolean> {
  const refundKey = `job:${jobId}:refunded:${placeId}`;
  const refundAmount = String(getCreditCost("UNLOCK_CONTACT"));

  if (process.env.NODE_ENV === "test") {
    const existing = await redis.get(refundKey);
    if (existing) return false;
    await redis.set(refundKey, refundAmount);
    return true;
  }

  const claimed = await redis.set(refundKey, refundAmount, "EX", 3600 * 24, "NX");
  return claimed === "OK";
}

export async function issueEnrichmentRefund(userId: string, cost: number, jobId: string) {
  // Unused but kept for API route import compatibility
}
