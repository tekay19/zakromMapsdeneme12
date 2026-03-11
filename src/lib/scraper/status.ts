export const SCRAPE_STATUSES = [
    "PENDING",
    "QUEUED",
    "PROCESSING",
    "COMPLETED",
    "FAILED",
    "SKIPPED",
] as const;

export type ScrapeStatus = (typeof SCRAPE_STATUSES)[number];

export const SCRAPE_FAILURE_CODES = [
    "NONE",
    "NETWORK_TIMEOUT",
    "DNS_ERROR",
    "HTTP_4XX",
    "HTTP_5XX",
    "SERVICE_UNAVAILABLE",
    "INVALID_URL",
    "NO_WEBSITE",
    "NO_VALID_EMAIL",
    "ROBOTS_DENIED",
    "SSRF_BLOCKED",
    "UNKNOWN",
] as const;

export type ScrapeFailureCode = (typeof SCRAPE_FAILURE_CODES)[number];

const STATUS_SET = new Set<string>(SCRAPE_STATUSES);

export function normalizeScrapeStatus(status: string | null | undefined, fallback: ScrapeStatus = "PENDING"): ScrapeStatus {
    const normalized = (status || "").trim().toUpperCase();
    if (STATUS_SET.has(normalized)) {
        return normalized as ScrapeStatus;
    }
    return fallback;
}

export function isTerminalScrapeStatus(status: string | null | undefined): boolean {
    const normalized = normalizeScrapeStatus(status, "FAILED");
    return normalized === "COMPLETED" || normalized === "FAILED" || normalized === "SKIPPED";
}

export function isRetryableFailureCode(code: ScrapeFailureCode | null | undefined): boolean {
    return code === "NETWORK_TIMEOUT" || code === "DNS_ERROR" || code === "HTTP_5XX" || code === "SERVICE_UNAVAILABLE";
}

export function normalizeFailureCode(code: string | null | undefined): ScrapeFailureCode {
    const normalized = (code || "").trim().toUpperCase();
    return SCRAPE_FAILURE_CODES.includes(normalized as ScrapeFailureCode)
        ? (normalized as ScrapeFailureCode)
        : "UNKNOWN";
}
