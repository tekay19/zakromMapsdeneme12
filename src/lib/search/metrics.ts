import { redis } from "@/lib/redis";
import { readScraperKpiSnapshot } from "@/lib/scraper/metrics";

const RUNAWAY_GUARD_KEY = "guardrail:runaway:block";
const API_CALLS_RECENT_KEY = "search:runaway:api_calls_recent";
const DEEP_PREFILL_EVENTS_KEY = "search:runaway:deep_prefill:events";
const RUNAWAY_KEY_TTL_SECONDS = 300;
const RUNAWAY_RECENT_SAMPLE_SIZE = 300;
const DEEP_PREFILL_WINDOW_MS = 5 * 60 * 1000;

export type RuntimeTamperGuardMode = "normal" | "cache_only" | "blocked";

export type RuntimeTamperGuardState = {
  mode: RuntimeTamperGuardMode;
  reason?: string;
  details?: {
    apiCallsPerRequestP95?: number;
    deepPrefill5m?: number;
    retryWasteRate?: number;
  };
  expiresAtMs?: number;
};

function metricsKey() {
  const day = new Date().toISOString().slice(0, 10);
  return `search:metrics:${day}`;
}

async function hincrbyfloatSafe(key: string, field: string, value: number) {
  try {
    await redis.hincrbyfloat(key, field, value);
  } catch {
    // Metrics should never break user flows.
  }
}

async function hincrbySafe(key: string, field: string, value = 1) {
  try {
    await redis.hincrby(key, field, value);
  } catch {
    // Metrics should never break user flows.
  }
}

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function percentile(values: number[], pct: number): number {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const boundedPct = Math.max(0, Math.min(100, pct));
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((boundedPct / 100) * sorted.length) - 1));
  return sorted[index] || 0;
}

function isRuntimeTamperGuardEnabled() {
  return process.env.SECURITY_RUNTIME_TAMPER_GUARD_ENABLED !== "false";
}

function resolveThresholds() {
  return {
    apiCallsPerRequestP95: Math.max(1, Math.floor(Number(process.env.RUNTIME_TAMPER_API_CALLS_P95_THRESHOLD || 60))),
    deepPrefill5m: Math.max(1, Math.floor(Number(process.env.RUNTIME_TAMPER_DEEP_PREFILL_5M_THRESHOLD || 120))),
    retryWasteRate: Math.max(0, Math.min(1, Number(process.env.RUNTIME_TAMPER_RETRY_WASTE_THRESHOLD || 0.15))),
  };
}

export async function readRuntimeTamperGuardState(): Promise<RuntimeTamperGuardState> {
  try {
    const raw = await redis.get(RUNAWAY_GUARD_KEY);
    if (!raw) return { mode: "normal" };
    const parsed = JSON.parse(raw) as RuntimeTamperGuardState;
    if (!parsed || typeof parsed !== "object") return { mode: "normal" };
    if (parsed.expiresAtMs && parsed.expiresAtMs <= Date.now()) return { mode: "normal" };
    return {
      mode: parsed.mode === "blocked" || parsed.mode === "cache_only" ? parsed.mode : "normal",
      reason: parsed.reason,
      details: parsed.details,
      expiresAtMs: parsed.expiresAtMs,
    };
  } catch {
    return { mode: "normal" };
  }
}

export async function triggerRuntimeTamperGuard(args: {
  mode: Exclude<RuntimeTamperGuardMode, "normal">;
  reason: string;
  details?: RuntimeTamperGuardState["details"];
}) {
  const payload: RuntimeTamperGuardState = {
    mode: args.mode,
    reason: args.reason,
    details: args.details,
    expiresAtMs: Date.now() + RUNAWAY_KEY_TTL_SECONDS * 1000,
  };
  try {
    await redis.set(RUNAWAY_GUARD_KEY, JSON.stringify(payload), "EX", RUNAWAY_KEY_TTL_SECONDS);
  } catch {
    // fail-open
  }
  return payload;
}

export async function recordSearchRequestMetric() {
  const key = metricsKey();
  await hincrbySafe(key, "search.requests", 1);
  await Promise.resolve((redis as any).expire?.(key, 60 * 60 * 24 * 45)).catch(() => {});
}

export async function recordSearchCacheHitMetric(layer: "redis" | "db" | "legacy") {
  const key = metricsKey();
  await hincrbySafe(key, "search.cache_hit", 1);
  await hincrbySafe(key, `search.cache_hit.${layer}`, 1);
}

export async function recordSearchApiCallMetric(fieldProfile: "lite" | "rich", count = 1) {
  const safeCount = Math.max(0, Math.floor(count || 0));
  if (safeCount === 0) return;
  const key = metricsKey();
  await hincrbySafe(key, "search.api_calls_per_request", safeCount);
  await hincrbySafe(key, `search.field_profile_used.${fieldProfile}`, safeCount);
}

export async function recordSearchApiCallsForRequest(args: {
  apiCalls: number;
  fieldProfile: "lite" | "rich";
}) {
  const apiCalls = Math.max(0, Math.floor(args.apiCalls || 0));
  const key = metricsKey();
  await hincrbySafe(key, "search.api_calls_per_request.sum", apiCalls);
  await hincrbySafe(key, "search.api_calls_per_request.count", 1);
  await hincrbySafe(key, `search.field_profile_request.${args.fieldProfile}`, 1);
  try {
    const multi = redis.multi();
    multi.lpush(API_CALLS_RECENT_KEY, String(apiCalls));
    multi.ltrim(API_CALLS_RECENT_KEY, 0, RUNAWAY_RECENT_SAMPLE_SIZE - 1);
    multi.expire(API_CALLS_RECENT_KEY, 60 * 60);
    await multi.exec();
  } catch {
    // metrics should not block
  }
}

export async function recordDeepPrefillCallMetric() {
  const key = metricsKey();
  await hincrbySafe(key, "search.deep.prefill_calls", 1);
  try {
    const now = Date.now();
    const eventId = `${now}:${Math.random().toString(36).slice(2, 10)}`;
    const multi = redis.multi();
    multi.zadd(DEEP_PREFILL_EVENTS_KEY, now, eventId);
    multi.zremrangebyscore(DEEP_PREFILL_EVENTS_KEY, 0, now - DEEP_PREFILL_WINDOW_MS);
    multi.expire(DEEP_PREFILL_EVENTS_KEY, Math.ceil(DEEP_PREFILL_WINDOW_MS / 1000) * 3);
    await multi.exec();
  } catch {
    // metrics should not block
  }
}

export async function recordQualityRecallDeltaMetric(deltaPct: number) {
  if (!Number.isFinite(deltaPct)) return;
  const key = metricsKey();
  await hincrbyfloatSafe(key, "search.quality.recall_delta.sum", Number(deltaPct.toFixed(6)));
  await hincrbySafe(key, "search.quality.recall_delta.count", 1);
}

export async function recordSearchBatchStartedMetric() {
  const key = metricsKey();
  await hincrbySafe(key, "search.batch.started", 1);
}

export async function recordSearchBatchCompletedMetric(args: {
  districtsScanned: number;
  uniquePlaces: number;
  creditsSpent: number;
}) {
  const key = metricsKey();
  await hincrbySafe(key, "search.batch.completed", 1);
  await hincrbySafe(key, "search.batch.districts_scanned", Math.max(0, Math.floor(args.districtsScanned || 0)));
  await hincrbySafe(key, "search.batch.unique_places", Math.max(0, Math.floor(args.uniquePlaces || 0)));
  await hincrbySafe(key, "search.batch.credits_spent", Math.max(0, Math.floor(args.creditsSpent || 0)));
}

export async function recordSearchBatchFailedMetric() {
  const key = metricsKey();
  await hincrbySafe(key, "search.batch.failed", 1);
}

export async function recordSearchBatchStopReasonMetric(
  reason: "target" | "credit_cap" | "exhausted" | "error"
) {
  const key = metricsKey();
  await hincrbySafe(key, `search.batch.stop_reason.${reason}`, 1);
}

export async function evaluateRuntimeTamperGuard(args?: {
  provider?: string;
  failClose?: boolean;
}): Promise<RuntimeTamperGuardState> {
  if (!isRuntimeTamperGuardEnabled()) {
    return { mode: "normal" };
  }

  const activeGuard = await readRuntimeTamperGuardState();
  if (activeGuard.mode !== "normal") {
    return activeGuard;
  }

  const thresholds = resolveThresholds();
  const now = Date.now();
  let apiCallsPerRequestP95 = 0;
  let deepPrefill5m = 0;
  let retryWasteRate = 0;

  try {
    const rawRecent = await redis.lrange(API_CALLS_RECENT_KEY, 0, RUNAWAY_RECENT_SAMPLE_SIZE - 1);
    const recentValues = rawRecent.map((value) => toNumber(value)).filter((value) => Number.isFinite(value));
    apiCallsPerRequestP95 = percentile(recentValues, 95);
  } catch {
    apiCallsPerRequestP95 = 0;
  }

  try {
    deepPrefill5m = await redis.zcount(DEEP_PREFILL_EVENTS_KEY, now - DEEP_PREFILL_WINDOW_MS, now);
  } catch {
    deepPrefill5m = 0;
  }

  try {
    const provider = (args?.provider || process.env.SCRAPER_PROVIDER || "legacy").trim().toLowerCase();
    const snapshot = await readScraperKpiSnapshot({ provider });
    retryWasteRate = Number(snapshot.retryWasteRate || 0);
  } catch {
    retryWasteRate = 0;
  }

  const breaches: string[] = [];
  if (apiCallsPerRequestP95 > thresholds.apiCallsPerRequestP95) {
    breaches.push("api_calls_per_request_p95");
  }
  if (deepPrefill5m > thresholds.deepPrefill5m) {
    breaches.push("deep_prefill_5m");
  }
  if (retryWasteRate > thresholds.retryWasteRate) {
    breaches.push("retry_waste_rate");
  }

  if (breaches.length === 0) {
    return { mode: "normal" };
  }

  const severe =
    Boolean(args?.failClose) ||
    apiCallsPerRequestP95 > thresholds.apiCallsPerRequestP95 * 1.5 ||
    deepPrefill5m > thresholds.deepPrefill5m * 2 ||
    retryWasteRate > Math.min(1, thresholds.retryWasteRate * 2);

  return triggerRuntimeTamperGuard({
    mode: severe ? "blocked" : "cache_only",
    reason: breaches.join(","),
    details: {
      apiCallsPerRequestP95,
      deepPrefill5m,
      retryWasteRate,
    },
  });
}
