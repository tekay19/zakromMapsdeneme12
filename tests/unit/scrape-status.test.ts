import { describe, expect, it } from "@jest/globals";
import { isRetryableFailureCode } from "@/lib/scraper/status";

describe("scrape status retry policy", () => {
  it("marks transient failures as retryable", () => {
    expect(isRetryableFailureCode("NETWORK_TIMEOUT")).toBe(true);
    expect(isRetryableFailureCode("DNS_ERROR")).toBe(true);
    expect(isRetryableFailureCode("HTTP_5XX")).toBe(true);
    expect(isRetryableFailureCode("SERVICE_UNAVAILABLE")).toBe(true);
  });

  it("marks deterministic failures as non-retryable", () => {
    expect(isRetryableFailureCode("HTTP_4XX")).toBe(false);
    expect(isRetryableFailureCode("ROBOTS_DENIED")).toBe(false);
    expect(isRetryableFailureCode("INVALID_URL")).toBe(false);
    expect(isRetryableFailureCode("NO_WEBSITE")).toBe(false);
    expect(isRetryableFailureCode("SSRF_BLOCKED")).toBe(false);
  });
});
