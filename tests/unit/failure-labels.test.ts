import { describe, expect, it } from "@jest/globals";
import { resolveFailureLabel } from "@/lib/ui/failure-labels";

describe("resolveFailureLabel", () => {
  it("maps known scraper failure codes", () => {
    expect(resolveFailureLabel("DNS_ERROR")).toContain("Alan");
    expect(resolveFailureLabel("DNS_ERROR")).toContain("e-posta");
    expect(resolveFailureLabel("NETWORK_TIMEOUT")).toContain("Zaman");
    expect(resolveFailureLabel("ROBOTS_DENIED")).toContain("Robots");
    expect(resolveFailureLabel("HTTP_4XX")).toContain("4xx");
    expect(resolveFailureLabel("HTTP_5XX")).toContain("5xx");
    expect(resolveFailureLabel("NO_WEBSITE")).toContain("Web Sitesi");
    expect(resolveFailureLabel("NO_VALID_EMAIL")).toContain("E-posta");
    expect(resolveFailureLabel("SSRF_BLOCKED")).toContain("SSRF");
  });

  it("falls back for unknown codes", () => {
    expect(resolveFailureLabel("UNKNOWN")).toBe("Kazıma Başarısız");
    expect(resolveFailureLabel(undefined)).toBe("Kazıma Başarısız");
  });
});
