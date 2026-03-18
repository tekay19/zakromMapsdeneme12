import { createHash } from "crypto";
import { redis } from "@/lib/redis";
import { withInflightLimiter } from "@/lib/traffic-control";
import { getScrapeProvider } from "@/lib/scraper/provider-factory";
import type { EmailEvidenceMap, ScrapeProvider, SearchFallbackResult } from "@/lib/scraper/providers/types";
import { normalizeFailureCode, type ScrapeFailureCode, type ScrapeStatus } from "@/lib/scraper/status";
import { logScraperTrace } from "@/lib/scraper/trace";
import { isSsrfBlockedError, resolveSafeScrapeUrl } from "@/lib/security/ssrf";

const DEFAULT_EXTRACT_TIMEOUT_MS = 28_000;
const DEFAULT_EMPTY_RESULT_CACHE_TTL_SECONDS = 30 * 60;
const DEFAULT_CACHE_TTL_SECONDS = 2_592_000; // 30 Gün
const DEFAULT_NON_RETRYABLE_FAILURE_CACHE_TTL_SECONDS = 15 * 60;
const DEFAULT_RETRYABLE_FAILURE_CACHE_TTL_SECONDS = 90;
const DEFAULT_DOMAIN_MAX_CONCURRENCY = 2;
const DEFAULT_GLOBAL_MAX_CONCURRENCY = 30;
const REQUEST_TIMEOUT_MS = Math.max(
  5_000,
  Number(process.env.SCRAPER_REQUEST_TIMEOUT_MS || DEFAULT_EXTRACT_TIMEOUT_MS)
);

export interface ScrapeOutcome {
  ok: boolean;
  emails: string[];
  socials: Record<string, string>;
  metaTitle?: string;
  metaDescription?: string;
  emailEvidence?: EmailEvidenceMap;
  diagnostics?: Record<string, unknown>;
  stagesUsed?: string[];
  stage1DurationMs?: number;
  stage2DurationMs?: number;
  costEstimateUsd?: number;
  provider?: string;
  pagesVisited: number;
  durationMs: number;
  retryable: boolean;
  failureCode: ScrapeFailureCode | null;
  failureMessage: string | null;
  fromCache: boolean;
  status: ScrapeStatus;
}

function normalizeUrl(input: string): string | null {
  const raw = (input || "").trim();
  if (!raw) return null;
  const withProtocol = raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withProtocol);
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function cacheKeyForUrl(url: string): string {
  const hash = createHash("sha256").update(url).digest("hex");
  return `extract:result:v3:${hash}`;
}

function looksLikeDnsFailure(lower: string): boolean {
  return (
    lower.includes("getaddrinfo") ||
    lower.includes("enotfound") ||
    lower.includes("name or service not known") ||
    lower.includes("temporary failure in name resolution") ||
    lower.includes("nodename nor servname provided") ||
    lower.includes("no address associated with hostname") ||
    lower.includes("failed to resolve host")
  );
}

export function classifyScraperException(
  error: unknown
): { code: ScrapeFailureCode; retryable: boolean; message: string } {
  const message = (error as any)?.message || String(error || "Unknown scraper error");
  if (isSsrfBlockedError(error) || message.toLowerCase().includes("ssrf blocked")) {
    return { code: "SSRF_BLOCKED", retryable: false, message };
  }
  const lower = message.toLowerCase();
  if (lower.includes("robots")) {
    return { code: "ROBOTS_DENIED", retryable: false, message };
  }
  if (
    lower.includes("http 4") ||
    lower.includes(" 4xx") ||
    lower.includes("forbidden") ||
    lower.includes("unauthorized")
  ) {
    return { code: "HTTP_4XX", retryable: false, message };
  }
  if (lower.includes("abort") || lower.includes("timeout") || lower.includes("timed out")) {
    return { code: "NETWORK_TIMEOUT", retryable: true, message };
  }
  if (looksLikeDnsFailure(lower)) {
    return { code: "DNS_ERROR", retryable: true, message };
  }
  if (lower.includes("invalid url")) {
    return { code: "INVALID_URL", retryable: false, message };
  }
  if (
    lower.includes("service unavailable") ||
    lower.includes("connection refused") ||
    lower.includes("cannot connect to host") ||
    lower.includes("connect call failed") ||
    lower.includes("server disconnected")
  ) {
    return { code: "SERVICE_UNAVAILABLE", retryable: true, message };
  }
  return { code: "UNKNOWN", retryable: true, message };
}

function buildFailureOutcome(args: {
  failureCode: ScrapeFailureCode;
  failureMessage: string;
  retryable: boolean;
  durationMs: number;
  provider?: string;
  fromCache?: boolean;
}): ScrapeOutcome {
  return {
    ok: false,
    emails: [],
    socials: {},
    metaTitle: "",
    metaDescription: "",
    emailEvidence: {},
    diagnostics: undefined,
    stagesUsed: [],
    stage1DurationMs: 0,
    stage2DurationMs: 0,
    costEstimateUsd: 0,
    provider: args.provider,
    pagesVisited: 0,
    durationMs: Math.max(0, Math.floor(args.durationMs)),
    retryable: args.retryable,
    failureCode: args.failureCode,
    failureMessage: args.failureMessage,
    fromCache: Boolean(args.fromCache),
    status: "FAILED",
  };
}

export class Scraper {
  constructor(private readonly provider: ScrapeProvider = getScrapeProvider()) { }

  async init() { }
  async close() { }

  async scrapeWebsite(url: string): Promise<ScrapeOutcome> {
    const startedAt = Date.now();
    const normalized = normalizeUrl(url);
    if (!normalized) {
      return buildFailureOutcome({
        failureCode: "INVALID_URL",
        failureMessage: "URL is invalid.",
        retryable: false,
        durationMs: Date.now() - startedAt,
        provider: this.provider.name,
      });
    }
    const ssrfGuardEnabled = process.env.SCRAPER_SSRF_GUARD_ENABLED !== "false";
    let safeUrl = normalized;
    if (ssrfGuardEnabled) {
      try {
        safeUrl = await resolveSafeScrapeUrl(normalized, {
          maxRedirects: 3,
          timeoutMs: Math.max(1000, Math.min(10000, Math.floor(REQUEST_TIMEOUT_MS / 2))),
        });
      } catch (error) {
        const classified = classifyScraperException(error);
        return buildFailureOutcome({
          failureCode: classified.code,
          failureMessage: classified.message,
          retryable: classified.retryable,
          durationMs: Date.now() - startedAt,
          provider: this.provider.name,
        });
      }
    }

    const successCacheTtl = Math.max(60, Number(process.env.CRAWL_RESULT_TTL_SECONDS || DEFAULT_CACHE_TTL_SECONDS));
    const emptyResultCacheTtl = Math.max(
      60,
      Number(process.env.SCRAPER_EMPTY_RESULT_CACHE_TTL_SECONDS || DEFAULT_EMPTY_RESULT_CACHE_TTL_SECONDS)
    );
    const nonRetryableFailureCacheTtl = Math.max(
      0,
      Number(
        process.env.CRAWL_NON_RETRYABLE_FAILURE_CACHE_TTL_SECONDS ||
        DEFAULT_NON_RETRYABLE_FAILURE_CACHE_TTL_SECONDS
      )
    );
    const retryableFailureCacheTtl = Math.max(
      0,
      Number(
        process.env.CRAWL_RETRYABLE_FAILURE_CACHE_TTL_SECONDS ||
        DEFAULT_RETRYABLE_FAILURE_CACHE_TTL_SECONDS
      )
    );
    const cacheKey = cacheKeyForUrl(safeUrl);

    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as ScrapeOutcome;
        return {
          ...parsed,
          fromCache: true,
          durationMs: Math.max(parsed.durationMs || 0, 0),
          status: parsed.ok ? "COMPLETED" : "FAILED",
        };
      }
    } catch {
      // Cache issues should not block scraping.
    }

    const host = new URL(safeUrl).hostname.toLowerCase();
    const maxDomainConcurrency = Math.max(
      1,
      Number(process.env.SCRAPER_DOMAIN_MAX_CONCURRENCY || DEFAULT_DOMAIN_MAX_CONCURRENCY)
    );
    const maxGlobalConcurrency = Math.max(
      1,
      Number(process.env.SCRAPER_GLOBAL_MAX_CONCURRENCY || DEFAULT_GLOBAL_MAX_CONCURRENCY)
    );

    const inflightStartedAt = Date.now();
    return withInflightLimiter("extract:global:inflight", maxGlobalConcurrency, 120, async () =>
      withInflightLimiter(`extract:domain:inflight:${host}`, maxDomainConcurrency, 120, async () => {
        const queueWaitMs = Date.now() - inflightStartedAt;
        try {
          const outcome = await this.provider.scrapeWebsite(safeUrl, {
            timeoutMs: REQUEST_TIMEOUT_MS,
          });

          const normalizedOutcome: ScrapeOutcome = {
            ok: outcome.ok,
            emails: Array.isArray(outcome.emails) ? outcome.emails : [],
            socials: outcome.socials || {},
            metaTitle: outcome.metaTitle || "",
            metaDescription: outcome.metaDescription || "",
            emailEvidence: outcome.emailEvidence || {},
            diagnostics: outcome.diagnostics,
            stagesUsed: Array.isArray(outcome.stagesUsed) ? outcome.stagesUsed : [],
            stage1DurationMs: Number.isFinite(Number(outcome.stage1DurationMs))
              ? Math.max(0, Number(outcome.stage1DurationMs))
              : 0,
            stage2DurationMs: Number.isFinite(Number(outcome.stage2DurationMs))
              ? Math.max(0, Number(outcome.stage2DurationMs))
              : 0,
            costEstimateUsd: Number.isFinite(Number(outcome.costEstimateUsd))
              ? Math.max(0, Number(outcome.costEstimateUsd))
              : 0,
            provider: this.provider.name,
            pagesVisited: Math.max(0, Number(outcome.pagesVisited || 0)),
            durationMs: Math.max(0, Number(outcome.durationMs || Date.now() - startedAt)),
            retryable: Boolean(outcome.retryable),
            failureCode: outcome.ok ? null : normalizeFailureCode(outcome.failureCode || "UNKNOWN"),
            failureMessage: outcome.ok ? null : outcome.failureMessage || "Scrape failed.",
            fromCache: false,
            status: outcome.ok ? "COMPLETED" : (outcome.status || "FAILED"),
          };

          const cacheTtlForOutcome = normalizedOutcome.ok
            ? (normalizedOutcome.emails.length > 0 ? successCacheTtl : emptyResultCacheTtl)
            : normalizedOutcome.retryable
              ? retryableFailureCacheTtl
              : nonRetryableFailureCacheTtl;

          if (cacheTtlForOutcome > 0) {
            try {
              await redis.set(cacheKey, JSON.stringify(normalizedOutcome), "EX", Math.floor(cacheTtlForOutcome));
            } catch {
              // Best-effort cache write.
            }
          }

          logScraperTrace({
            type: "SCRAPER_OUTCOME",
            provider: this.provider.name,
            endpoint: "scrapeWebsite",
            queueWaitMs,
            latencyMs: normalizedOutcome.durationMs,
            data: {
              ok: normalizedOutcome.ok,
              failureCode: normalizedOutcome.failureCode,
              pagesVisited: normalizedOutcome.pagesVisited,
            },
          });

          return normalizedOutcome;
        } catch (error) {
          const classified = classifyScraperException(error);
          logScraperTrace({
            type: "SCRAPER_EXCEPTION",
            provider: this.provider.name,
            endpoint: "scrapeWebsite",
            queueWaitMs,
            data: {
              failureCode: classified.code,
              retryable: classified.retryable,
              message: classified.message,
            },
          });
          return buildFailureOutcome({
            failureCode: classified.code,
            failureMessage: classified.message,
            retryable: classified.retryable,
            durationMs: Date.now() - startedAt,
            provider: this.provider.name,
          });
        }
      })
    );
  }

  async searchFallback(query: string): Promise<SearchFallbackResult> {
    const trimmed = (query || "").trim();
    if (!trimmed || typeof this.provider.searchFallback !== "function") {
      return { emails: [], socials: {}, emailEvidence: {}, providersUsed: [], durationMs: 0, pagesVisited: 0 };
    }

    try {
      const result = await this.provider.searchFallback(trimmed, { timeoutMs: REQUEST_TIMEOUT_MS });
      return {
        emails: Array.isArray(result?.emails) ? result.emails : [],
        socials: result?.socials || {},
        emailEvidence: result?.emailEvidence || {},
        diagnostics: result?.diagnostics,
        providersUsed: Array.isArray(result?.providersUsed) ? result.providersUsed : [],
        durationMs: Number.isFinite(Number(result?.durationMs)) ? Math.max(0, Number(result.durationMs)) : 0,
        pagesVisited: Number.isFinite(Number(result?.pagesVisited)) ? Math.max(0, Number(result.pagesVisited)) : 0,
      };
    } catch (error) {
      logScraperTrace({
        type: "SCRAPER_EXCEPTION",
        provider: this.provider.name,
        endpoint: "searchFallback",
        data: {
          message: (error as any)?.message || String(error),
        },
      });
      return { emails: [], socials: {}, emailEvidence: {}, providersUsed: [], durationMs: 0, pagesVisited: 0 };
    }
  }
}

export const scraper = new Scraper();
