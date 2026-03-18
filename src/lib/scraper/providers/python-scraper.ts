const randomUUID = (): string => globalThis.crypto.randomUUID();
import type { Viewport } from "@/lib/grid-generator";
import type { ScrapeFailureCode } from "@/lib/scraper/status";
import { normalizeFailureCode } from "@/lib/scraper/status";
import { logScraperTrace } from "@/lib/scraper/trace";
import type {
  EmailEvidenceMap,
  EmailEvidenceSource,
  PlaceDetailsResult,
  ProviderScrapeOutcome,
  ScrapeProvider,
  ScrapeProviderContext,
  ScrapedPlace,
} from "@/lib/scraper/providers/types";
import { isSsrfBlockedError, resolveSafeScrapeUrl } from "@/lib/security/ssrf";

const PYTHON_SERVICE_URL = (process.env.PYTHON_SERVICE_URL || "http://localhost:8000").trim();
const DEFAULT_TIMEOUT_MS = Math.max(5000, Number(process.env.SCRAPER_REQUEST_TIMEOUT_MS || 45_000));
const DEFAULT_ESTIMATED_COST_PER_CALL_USD = 0.004;

function resolvePythonServiceUrls() {
  const candidates = [PYTHON_SERVICE_URL];

  try {
    const parsed = new URL(PYTHON_SERVICE_URL);
    if (parsed.hostname === "localhost") {
      parsed.hostname = "127.0.0.1";
      candidates.push(parsed.toString());
    }
  } catch {
    // ignore malformed overrides and let fetch fail naturally
  }

  return Array.from(new Set(candidates.map((value) => value.replace(/\/$/, ""))));
}

async function fetchFromPythonService(endpoint: string, init: RequestInit) {
  let lastError: unknown = null;

  for (const baseUrl of resolvePythonServiceUrls()) {
    try {
      return await fetch(`${baseUrl}${endpoint}`, init);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Python service unavailable.");
}

function toNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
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

function sanitizeEmails(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const clean = item.trim().toLowerCase();
    if (!clean) continue;
    out.add(clean);
  }
  return Array.from(out);
}

function sanitizeSocials(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(value)) {
    if (typeof val === "string" && val.trim().length > 0) {
      out[key] = val.trim();
    }
  }
  return out;
}

function sanitizeEmailEvidence(value: unknown): EmailEvidenceMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: EmailEvidenceMap = {};
  const allowed = new Set<EmailEvidenceSource>([
    "json_ld",
    "mailto",
    "visible_text",
    "obfuscated_text",
    "ocr_image",
    "cloudflare_cfemail",
    "script_concat",
    "form_action",
    "form_hidden_field",
    "contact_page_bonus",
    "search_result_snippet",
    "search_result_page",
    "google_search_result",
  ]);

  for (const [email, sources] of Object.entries(value)) {
    if (!Array.isArray(sources)) continue;
    const normalizedSources = Array.from(
      new Set(
        sources
          .filter((s): s is string => typeof s === "string")
          .map((s) => s.trim().toLowerCase())
          .filter((s): s is EmailEvidenceSource => allowed.has(s as EmailEvidenceSource))
      )
    );
    if (normalizedSources.length > 0) out[email.toLowerCase()] = normalizedSources;
  }

  return out;
}

function sanitizeDiagnostics(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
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

function classifyMessage(message: string): { code: ScrapeFailureCode; retryable: boolean } {
  const lower = message.toLowerCase();
  if (lower.includes("ssrf blocked")) {
    return { code: "SSRF_BLOCKED", retryable: false };
  }
  if (lower.includes("abort") || lower.includes("timeout") || lower.includes("timed out")) {
    return { code: "NETWORK_TIMEOUT", retryable: true };
  }
  if (looksLikeDnsFailure(lower)) {
    return { code: "DNS_ERROR", retryable: true };
  }
  if (lower.includes("invalid url")) {
    return { code: "INVALID_URL", retryable: false };
  }
  if (lower.includes("robots")) {
    return { code: "ROBOTS_DENIED", retryable: false };
  }
  if (
    lower.includes("service unavailable") ||
    lower.includes("connection refused") ||
    lower.includes("cannot connect to host") ||
    lower.includes("connect call failed") ||
    lower.includes("server disconnected")
  ) {
    return { code: "SERVICE_UNAVAILABLE", retryable: true };
  }
  return { code: "UNKNOWN", retryable: true };
}

function failureFromHttpStatus(status: number): { code: ScrapeFailureCode; retryable: boolean } {
  if (status >= 500) return { code: "HTTP_5XX", retryable: true };
  if (status >= 400) return { code: "HTTP_4XX", retryable: false };
  return { code: "SERVICE_UNAVAILABLE", retryable: true };
}

function buildFailureOutcome(args: {
  failureCode: ScrapeFailureCode;
  failureMessage: string;
  retryable: boolean;
  durationMs: number;
}): ProviderScrapeOutcome {
  return {
    ok: false,
    emails: [],
    socials: {},
    metaTitle: "",
    metaDescription: "",
    pagesVisited: 0,
    durationMs: Math.max(0, Math.floor(args.durationMs)),
    retryable: args.retryable,
    failureCode: args.failureCode,
    failureMessage: args.failureMessage,
    status: "FAILED",
  };
}

export class PythonScraperProvider implements ScrapeProvider {
  public readonly name = "python";
  private readonly proxyList: string[] = [];
  private readonly estimatedCostPerCallUsd = Math.max(
    0,
    Number(process.env.PYTHON_SCRAPER_ESTIMATED_COST_PER_CALL_USD || DEFAULT_ESTIMATED_COST_PER_CALL_USD)
  );

  constructor() {
    const envProxies = process.env.PROXY_LIST;
    if (envProxies) {
      this.proxyList.push(...envProxies.split(",").map((p) => p.trim()).filter((p) => p.length > 0));
      console.log(`[Scraper] Loaded ${this.proxyList.length} proxies.`);
    }
  }

  async scrapeWebsite(url: string, context?: ScrapeProviderContext): Promise<ProviderScrapeOutcome> {
    const startedAt = Date.now();
    const normalized = normalizeUrl(url);
    if (!normalized) {
      return buildFailureOutcome({
        failureCode: "INVALID_URL",
        failureMessage: "URL is invalid.",
        retryable: false,
        durationMs: Date.now() - startedAt,
      });
    }
    let safeUrl = normalized;
    if (process.env.SCRAPER_SSRF_GUARD_ENABLED !== "false") {
      try {
        safeUrl = await resolveSafeScrapeUrl(normalized, {
          maxRedirects: 3,
          timeoutMs: Math.max(5000, Math.floor(DEFAULT_TIMEOUT_MS * 0.75)),
        });
      } catch (error) {
        const message = (error as any)?.message || "SSRF blocked";
        if (isSsrfBlockedError(error)) {
          return buildFailureOutcome({
            failureCode: "SSRF_BLOCKED",
            failureMessage: message,
            retryable: false,
            durationMs: Date.now() - startedAt,
          });
        }
        const classified = classifyMessage(message);
        return buildFailureOutcome({
          failureCode: classified.code,
          failureMessage: message,
          retryable: classified.retryable,
          durationMs: Date.now() - startedAt,
        });
      }
    }

    const timeoutMs = Math.max(5000, context?.timeoutMs || DEFAULT_TIMEOUT_MS);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const scanId = context?.scanId || randomUUID();

    try {
      logScraperTrace({
        type: "SCRAPER_PROVIDER_REQUEST",
        scanId,
        provider: this.name,
        endpoint: "/extract",
        attempt: 1,
        data: { timeoutMs },
      });

      const response = await fetchFromPythonService("/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: safeUrl }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startedAt;

      if (!response.ok) {
        const failure = failureFromHttpStatus(response.status);
        return buildFailureOutcome({
          failureCode: failure.code,
          failureMessage: `Python extraction service returned ${response.status}`,
          retryable: failure.retryable,
          durationMs: latencyMs,
        });
      }

      let payload: any;
      try {
        payload = await response.json();
      } catch {
        return buildFailureOutcome({
          failureCode: "SERVICE_UNAVAILABLE",
          failureMessage: "Python extraction service returned invalid JSON.",
          retryable: true,
          durationMs: latencyMs,
        });
      }

      if (payload?.ok !== true) {
        const code = normalizeFailureCode(payload?.error?.code);
        const retryable =
          typeof payload?.error?.retryable === "boolean"
            ? payload.error.retryable
            : ["NETWORK_TIMEOUT", "DNS_ERROR", "HTTP_5XX", "SERVICE_UNAVAILABLE"].includes(code);

        return buildFailureOutcome({
          failureCode: code,
          failureMessage: payload?.error?.message || "Python extractor failed.",
          retryable,
          durationMs: toNumber(payload?.durationMs, latencyMs),
        });
      }

      logScraperTrace({
        type: "SCRAPER_PROVIDER_RESPONSE",
        scanId,
        provider: this.name,
        endpoint: "/extract",
        attempt: 1,
        latencyMs,
      });

      return {
        ok: true,
        emails: sanitizeEmails(payload?.emails),
        socials: sanitizeSocials(payload?.socials),
        metaTitle: typeof payload?.metaTitle === "string" ? payload.metaTitle : "",
        metaDescription: typeof payload?.metaDescription === "string" ? payload.metaDescription : "",
        emailEvidence: sanitizeEmailEvidence(payload?.emailEvidence),
        diagnostics: sanitizeDiagnostics(payload?.diagnostics),
        stagesUsed: Array.isArray(payload?.stagesUsed)
          ? payload.stagesUsed.filter((s: unknown) => typeof s === "string")
          : [],
        stage1DurationMs: Math.max(0, toNumber(payload?.stage1DurationMs, 0)),
        stage2DurationMs: Math.max(0, toNumber(payload?.stage2DurationMs, 0)),
        costEstimateUsd: Math.max(0, toNumber(payload?.costEstimateUsd, this.estimatedCostPerCallUsd)),
        pagesVisited: Math.max(0, toNumber(payload?.pagesVisited, 1)),
        durationMs: Math.max(0, toNumber(payload?.durationMs, latencyMs)),
        retryable: false,
        failureCode: null,
        failureMessage: null,
        status: "COMPLETED",
      };
    } catch (error) {
      const message = (error as any)?.message || String(error);
      const classified = classifyMessage(message);
      return buildFailureOutcome({
        failureCode: classified.code,
        failureMessage: message,
        retryable: classified.retryable,
        durationMs: Date.now() - startedAt,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  async scanRegion(query: string, viewport: Viewport, context?: ScrapeProviderContext): Promise<ScrapedPlace[]> {
    const scanId = context?.scanId || randomUUID();
    const startedAt = Date.now();
    logScraperTrace({
      type: "MAPS_SCAN_START",
      scanId,
      provider: this.name,
      endpoint: "python-scan",
      data: { query, viewport },
    });

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90000);
      try {
        const response = await fetchFromPythonService("/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, viewport }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Python service returned ${response.status}`);
        }

        const data = await response.json();
        const places = data.places || [];

        logScraperTrace({
          type: "MAPS_SCAN_DONE",
          scanId,
          provider: this.name,
          endpoint: "python-scan",
          latencyMs: Date.now() - startedAt,
          data: { count: places.length },
        });

        return places;
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      logScraperTrace({
        type: "MAPS_SCAN_FAILED",
        scanId,
        provider: this.name,
        endpoint: "python-scan",
        latencyMs: Date.now() - startedAt,
        data: { message: (error as any)?.message || String(error) },
      });
      return [];
    }
  }

  async scrapePlaceDetails(googleId: string, context?: ScrapeProviderContext): Promise<PlaceDetailsResult> {
    const scanId = context?.scanId || randomUUID();
    const startedAt = Date.now();

    const placeId = (googleId || "").split("/").pop() || googleId;
    if (!placeId || placeId.includes("0x")) {
      return { website: null, phone: null, address: null, url: null, placeId: placeId || null };
    }

    logScraperTrace({
      type: "MAPS_DETAILS_START",
      scanId,
      provider: this.name,
      endpoint: "python-place-details",
      data: { googleId, placeId },
    });

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 60000);
      try {
        const response = await fetchFromPythonService("/place-details", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ googleId: placeId }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Python service returned ${response.status}`);
        }

        const data = await response.json();

        logScraperTrace({
          type: "MAPS_DETAILS_DONE",
          scanId,
          provider: this.name,
          endpoint: "python-place-details",
          latencyMs: Date.now() - startedAt,
        });

        return {
          website: data.website || null,
          phone: data.phone || null,
          address: data.address || null,
          url: data.url || null,
          placeId,
        };
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      logScraperTrace({
        type: "MAPS_DETAILS_FAILED",
        scanId,
        provider: this.name,
        endpoint: "python-place-details",
        latencyMs: Date.now() - startedAt,
        data: { message: String(error) },
      });
      return { website: null, phone: null, address: null, url: null, placeId };
    }
  }

  async searchFallback(query: string, context?: ScrapeProviderContext): Promise<{
    emails: string[];
    socials: Record<string, string>;
    emailEvidence?: EmailEvidenceMap;
    diagnostics?: Record<string, unknown>;
    providersUsed?: string[];
    durationMs?: number;
    pagesVisited?: number;
  }> {
    const scanId = context?.scanId || randomUUID();
    const startedAt = Date.now();

    logScraperTrace({
      type: "MAPS_SCAN_START",
      scanId,
      provider: this.name,
      endpoint: "python-fallback-search",
      data: { query },
    });

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90000);
      try {
        const response = await fetchFromPythonService("/fallback-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Python service returned ${response.status}`);
        }

        const data = await response.json();

        logScraperTrace({
          type: "MAPS_SCAN_DONE",
          scanId,
          provider: this.name,
          endpoint: "python-fallback-search",
          latencyMs: Date.now() - startedAt,
        });

        return {
          emails: data.emails || [],
          socials: data.socials || {},
          emailEvidence: sanitizeEmailEvidence(data.emailEvidence),
          diagnostics: sanitizeDiagnostics(data.diagnostics),
          providersUsed: Array.isArray(data.providersUsed)
            ? data.providersUsed.filter((value: unknown): value is string => typeof value === "string" && value.trim().length > 0)
            : [],
          durationMs: Math.max(0, toNumber(data.durationMs, Date.now() - startedAt)),
          pagesVisited: Math.max(0, toNumber(data.pagesVisited, 0)),
        };
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      logScraperTrace({
        type: "MAPS_SCAN_FAILED",
        scanId,
        provider: this.name,
        endpoint: "python-fallback-search",
        latencyMs: Date.now() - startedAt,
        data: { message: (error as any)?.message || String(error) },
      });
      return { emails: [], socials: {}, emailEvidence: {}, diagnostics: undefined, providersUsed: [], durationMs: Date.now() - startedAt, pagesVisited: 0 };
    }
  }
}
