import { redis } from "@/lib/redis";

const DEFAULT_RELEASE_TAG = "dev";
const DEFAULT_KEY_TTL_SECONDS = 60 * 60 * 24 * 120; // 120 days

export type ScraperKpiCounters = {
  completedJobs: number;
  jobsWithEmail: number;
  foundEmailCount: number;
  validEmailCount: number;
  estimatedCostUsdTotal: number;
  firstEmailLatencyMsSum: number;
  firstEmailLatencyMsCount: number;
  retryAttemptsTotal: number;
  retryWasteTotal: number;
};

export type ScraperKpiSnapshot = {
  key: string;
  releaseTag: string;
  provider: string;
  counters: ScraperKpiCounters;
  emailFoundRate: number;
  validEmailRate: number;
  crawlCostPerValidEmail: number;
  firstEmailLatencyMsAvg: number;
  retryWasteRate: number;
};

type HashReader = {
  hgetall: (key: string) => Promise<Record<string, string>>;
};

function toInt(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
}

function toFloat(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function normalizeRate(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Number(value.toFixed(6));
}

function parseCounters(raw: Record<string, string>): ScraperKpiCounters {
  return {
    completedJobs: toInt(raw.completed_jobs),
    jobsWithEmail: toInt(raw.jobs_with_email),
    foundEmailCount: toInt(raw.found_email_count),
    validEmailCount: toInt(raw.valid_email_count),
    estimatedCostUsdTotal: Number(toFloat(raw.estimated_cost_usd_total).toFixed(6)),
    firstEmailLatencyMsSum: toFloat(raw.first_email_latency_ms_sum),
    firstEmailLatencyMsCount: toInt(raw.first_email_latency_ms_count),
    retryAttemptsTotal: toInt(raw.retry_attempts_total),
    retryWasteTotal: toInt(raw.retry_waste_total),
  };
}

export function resolveScraperReleaseTag() {
  const raw = (process.env.SCRAPER_RELEASE_TAG || "").trim();
  return raw.length > 0 ? raw : DEFAULT_RELEASE_TAG;
}

export function buildScraperKpiKey(releaseTag: string, provider: string) {
  return `scraper:kpi:${releaseTag}:${provider}`;
}

export function computeScraperKpiSnapshot(args: {
  releaseTag: string;
  provider: string;
  counters: ScraperKpiCounters;
}): ScraperKpiSnapshot {
  const { releaseTag, provider, counters } = args;
  const emailFoundRate =
    counters.completedJobs > 0 ? counters.jobsWithEmail / counters.completedJobs : 0;
  const validEmailRate =
    counters.foundEmailCount > 0 ? counters.validEmailCount / counters.foundEmailCount : 0;
  const crawlCostPerValidEmail =
    counters.validEmailCount > 0
      ? counters.estimatedCostUsdTotal / counters.validEmailCount
      : 0;
  const firstEmailLatencyMsAvg =
    counters.firstEmailLatencyMsCount > 0
      ? counters.firstEmailLatencyMsSum / counters.firstEmailLatencyMsCount
      : 0;
  const retryWasteRate =
    counters.retryAttemptsTotal > 0
      ? counters.retryWasteTotal / counters.retryAttemptsTotal
      : 0;

  return {
    key: buildScraperKpiKey(releaseTag, provider),
    releaseTag,
    provider,
    counters,
    emailFoundRate: normalizeRate(emailFoundRate),
    validEmailRate: normalizeRate(validEmailRate),
    crawlCostPerValidEmail: normalizeRate(crawlCostPerValidEmail),
    firstEmailLatencyMsAvg: normalizeRate(firstEmailLatencyMsAvg),
    retryWasteRate: normalizeRate(retryWasteRate),
  };
}

export async function recordScraperKpiEvent(args: {
  provider: string;
  foundEmailCount: number;
  validEmailCount: number;
  estimatedCostUsd: number;
  firstEmailLatencyMs?: number | null;
  retryAttempted?: boolean;
  retryWasted?: boolean;
  releaseTag?: string;
}) {
  const releaseTag = args.releaseTag || resolveScraperReleaseTag();
  const provider = (args.provider || "unknown").trim().toLowerCase();
  const key = buildScraperKpiKey(releaseTag, provider);
  const ttlSeconds = Math.max(
    60,
    Math.floor(Number(process.env.SCRAPER_KPI_TTL_SECONDS || DEFAULT_KEY_TTL_SECONDS))
  );
  const foundEmailCount = toInt(args.foundEmailCount);
  const validEmailCount = toInt(args.validEmailCount);
  const estimatedCostUsd = toFloat(args.estimatedCostUsd);
  const jobsWithEmail = foundEmailCount > 0 ? 1 : 0;
  const firstEmailLatencyMs = toFloat(args.firstEmailLatencyMs);
  const hasFirstEmailLatency = Number.isFinite(Number(args.firstEmailLatencyMs)) && Number(args.firstEmailLatencyMs) > 0;
  const retryAttempted = Boolean(args.retryAttempted);
  const retryWasted = Boolean(args.retryWasted);

  const multi = redis.multi();
  multi.hincrby(key, "completed_jobs", 1);
  multi.hincrby(key, "jobs_with_email", jobsWithEmail);
  multi.hincrby(key, "found_email_count", foundEmailCount);
  multi.hincrby(key, "valid_email_count", validEmailCount);
  multi.hincrbyfloat(key, "estimated_cost_usd_total", estimatedCostUsd);
  if (hasFirstEmailLatency) {
    multi.hincrbyfloat(key, "first_email_latency_ms_sum", firstEmailLatencyMs);
    multi.hincrby(key, "first_email_latency_ms_count", 1);
  }
  if (retryAttempted) {
    multi.hincrby(key, "retry_attempts_total", 1);
  }
  if (retryWasted) {
    multi.hincrby(key, "retry_waste_total", 1);
  }
  multi.expire(key, ttlSeconds);
  await multi.exec();
}

export async function recordScraperRetryEvent(args: {
  provider: string;
  attempted?: number;
  wasted?: number;
  releaseTag?: string;
}) {
  const releaseTag = args.releaseTag || resolveScraperReleaseTag();
  const provider = (args.provider || "unknown").trim().toLowerCase();
  const key = buildScraperKpiKey(releaseTag, provider);
  const ttlSeconds = Math.max(
    60,
    Math.floor(Number(process.env.SCRAPER_KPI_TTL_SECONDS || DEFAULT_KEY_TTL_SECONDS))
  );
  const attempted = toInt(args.attempted);
  const wasted = toInt(args.wasted);
  if (attempted <= 0 && wasted <= 0) return;

  const multi = redis.multi();
  if (attempted > 0) {
    multi.hincrby(key, "retry_attempts_total", attempted);
  }
  if (wasted > 0) {
    multi.hincrby(key, "retry_waste_total", wasted);
  }
  multi.expire(key, ttlSeconds);
  await multi.exec();
}

export async function readScraperKpiSnapshot(args: {
  provider: string;
  releaseTag?: string;
  reader?: HashReader;
}): Promise<ScraperKpiSnapshot> {
  const releaseTag = args.releaseTag || resolveScraperReleaseTag();
  const provider = (args.provider || "unknown").trim().toLowerCase();
  const key = buildScraperKpiKey(releaseTag, provider);
  const reader = args.reader || redis;
  const raw = await reader.hgetall(key);
  const counters = parseCounters(raw || {});
  return computeScraperKpiSnapshot({ releaseTag, provider, counters });
}
