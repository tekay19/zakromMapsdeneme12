import { describe, expect, it } from "@jest/globals";
import {
  assertScrapeUrlSafe,
  isPrivateOrLocalIp,
  isSsrfBlockedError,
  resolveSafeScrapeUrl,
} from "@/lib/security/ssrf";

describe("ssrf guard", () => {
  it("blocks localhost targets", async () => {
    await expect(assertScrapeUrlSafe("http://localhost/test")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("blocks metadata endpoints", async () => {
    await expect(assertScrapeUrlSafe("http://169.254.169.254/latest/meta-data")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("marks private ranges as local", () => {
    expect(isPrivateOrLocalIp("10.0.1.3")).toBe(true);
    expect(isPrivateOrLocalIp("192.168.10.15")).toBe(true);
    expect(isPrivateOrLocalIp("8.8.8.8")).toBe(false);
  });

  it("rejects unsupported protocols with SSRF error", async () => {
    let thrown: unknown;
    try {
      await resolveSafeScrapeUrl("ftp://example.com/file.txt");
    } catch (error) {
      thrown = error;
    }
    expect(isSsrfBlockedError(thrown)).toBe(true);
  });
});

