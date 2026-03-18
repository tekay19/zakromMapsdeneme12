import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

type HealthStatus = {
  database: { status: "healthy" | "error" | "unknown"; latencyMs: number };
  redis: { status: "healthy" | "error" | "unknown"; latencyMs: number };
  scraper: { status: "healthy" | "error" | "unknown"; latencyMs: number };
};

type HealthCacheEntry = {
  expiresAt: number;
  value: HealthStatus | null;
  pending: Promise<HealthStatus> | null;
};

const NO_STORE_HEADERS = {
  "cache-control": "no-store",
};

const ADMIN_HEALTH_CACHE_TTL_MS = Math.max(1_000, Number(process.env.ADMIN_HEALTH_CACHE_TTL_MS || 5_000));
const SCRAPER_HEALTH_TIMEOUT_MS = Math.max(500, Number(process.env.ADMIN_SCRAPER_HEALTH_TIMEOUT_MS || 1_500));

const globalForAdminHealth = global as typeof globalThis & {
  __adminHealthCache?: HealthCacheEntry;
};

function getHealthCache(): HealthCacheEntry {
  if (!globalForAdminHealth.__adminHealthCache) {
    globalForAdminHealth.__adminHealthCache = {
      expiresAt: 0,
      value: null,
      pending: null,
    };
  }

  return globalForAdminHealth.__adminHealthCache;
}

function normalizeServiceUrl(value: string) {
  try {
    const parsed = new URL(value);
    if (parsed.pathname && parsed.pathname !== "/") {
      return parsed.toString();
    }
  } catch {
    // Fall back to string normalization below.
  }

  return value.endsWith("/") ? value : `${value}/`;
}

function resolveScraperHealthUrls() {
  const configured = (
    process.env.SCRAPER_HEALTH_URL ||
    process.env.PYTHON_SERVICE_HEALTH_URL ||
    process.env.PYTHON_SERVICE_URL ||
    process.env.SCRAPER_SERVICE_URL ||
    "http://127.0.0.1:8000"
  ).trim();
  const candidates = [configured];

  try {
    const parsed = new URL(configured);
    if (parsed.hostname === "localhost") {
      parsed.hostname = "127.0.0.1";
      candidates.push(parsed.toString());
    }
  } catch {
    // Let fetch surface malformed overrides.
  }

  return Array.from(new Set(candidates.map(normalizeServiceUrl)));
}

async function checkDatabase(): Promise<HealthStatus["database"]> {
  const startedAt = Date.now();

  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "healthy", latencyMs: Date.now() - startedAt };
  } catch {
    return { status: "error", latencyMs: 0 };
  }
}

async function checkRedis(): Promise<HealthStatus["redis"]> {
  const startedAt = Date.now();

  try {
    await redis.ping();
    return { status: "healthy", latencyMs: Date.now() - startedAt };
  } catch {
    return { status: "error", latencyMs: 0 };
  }
}

async function checkScraper(): Promise<HealthStatus["scraper"]> {
  for (const scraperUrl of resolveScraperHealthUrls()) {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SCRAPER_HEALTH_TIMEOUT_MS);

    try {
      const response = await fetch(scraperUrl, {
        cache: "no-store",
        signal: controller.signal,
      });

      if (response.ok) {
        return { status: "healthy", latencyMs: Date.now() - startedAt };
      }
    } catch {
      // Try the next candidate.
    } finally {
      clearTimeout(timeout);
    }
  }

  return { status: "error", latencyMs: 0 };
}

async function readHealthSnapshot() {
  const [database, redisStatus, scraper] = await Promise.all([checkDatabase(), checkRedis(), checkScraper()]);

  return {
    database,
    redis: redisStatus,
    scraper,
  } satisfies HealthStatus;
}

async function readCachedHealthSnapshot() {
  const cache = getHealthCache();
  const now = Date.now();

  if (cache.value && cache.expiresAt > now) {
    return cache.value;
  }

  if (cache.pending) {
    return cache.pending;
  }

  cache.pending = readHealthSnapshot()
    .then((value) => {
      cache.value = value;
      cache.expiresAt = Date.now() + ADMIN_HEALTH_CACHE_TTL_MS;
      return value;
    })
    .finally(() => {
      cache.pending = null;
    });

  return cache.pending;
}

export async function GET() {
  try {
    await requireAdmin();

    const health = await readCachedHealthSnapshot();
    return Response.json(health, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
