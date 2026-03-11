import { redis } from "@/lib/redis";

const DEFAULT_TTL_SECONDS = 3600;

export type WideSearchStopReason = "target" | "credit_cap" | "exhausted" | "error";

export type WideSearchProgress = {
  kind: "wide_search";
  districtsTotal: number;
  districtsDone: number;
  queriesDone: number;
  uniqueCount: number;
  consumedCredits: number;
  creditCap: number;
  targetUnique: number;
  startedAtMs: number;
  updatedAtMs: number;
  stopReason?: WideSearchStopReason;
};

function clampTtl(ttlSec: number) {
  if (!Number.isFinite(ttlSec) || ttlSec <= 0) return DEFAULT_TTL_SECONDS;
  return Math.max(60, Math.floor(ttlSec));
}

function progressKey(jobId: string) {
  return `job:${jobId}:progress`;
}

function toInt(value: unknown) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor(parsed));
}

function parseStopReason(value: unknown): WideSearchStopReason | undefined {
  const text = String(value || "").trim().toLowerCase();
  if (text === "target" || text === "credit_cap" || text === "exhausted" || text === "error") {
    return text;
  }
  return undefined;
}

export async function writeWideSearchProgress(
  jobId: string,
  progress: WideSearchProgress,
  ttlSec: number = DEFAULT_TTL_SECONDS
) {
  const ttl = clampTtl(ttlSec);
  const key = progressKey(jobId);
  const stopReason = parseStopReason(progress.stopReason);

  await redis
    .multi()
    .hset(
      key,
      "kind",
      "wide_search",
      "districtsTotal",
      String(toInt(progress.districtsTotal)),
      "districtsDone",
      String(toInt(progress.districtsDone)),
      "queriesDone",
      String(toInt(progress.queriesDone)),
      "uniqueCount",
      String(toInt(progress.uniqueCount)),
      "consumedCredits",
      String(toInt(progress.consumedCredits)),
      "creditCap",
      String(toInt(progress.creditCap)),
      "targetUnique",
      String(toInt(progress.targetUnique)),
      "startedAtMs",
      String(toInt(progress.startedAtMs)),
      "updatedAtMs",
      String(toInt(progress.updatedAtMs)),
      "stopReason",
      stopReason || ""
    )
    .expire(key, ttl)
    .exec();
}

export async function readWideSearchProgress(jobId: string): Promise<WideSearchProgress | null> {
  const raw = await redis.hgetall(progressKey(jobId));
  if (!raw || Object.keys(raw).length === 0) return null;
  if (raw.kind !== "wide_search") return null;

  return {
    kind: "wide_search",
    districtsTotal: toInt(raw.districtsTotal),
    districtsDone: toInt(raw.districtsDone),
    queriesDone: toInt(raw.queriesDone),
    uniqueCount: toInt(raw.uniqueCount),
    consumedCredits: toInt(raw.consumedCredits),
    creditCap: toInt(raw.creditCap),
    targetUnique: toInt(raw.targetUnique),
    startedAtMs: toInt(raw.startedAtMs),
    updatedAtMs: toInt(raw.updatedAtMs),
    stopReason: parseStopReason(raw.stopReason),
  };
}
