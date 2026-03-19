import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const dnsLookupMock = jest.fn();

jest.mock("node:dns/promises", () => ({
  __esModule: true,
  default: {
    lookup: (...args: any[]) => dnsLookupMock(...args),
  },
}));

async function loadModule() {
  return import("../ssrf");
}

describe("ssrf helpers (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
    dnsLookupMock.mockReset();
    (global as any).fetch = jest.fn();
    delete process.env.GOOGLE_PLACES_MOCK;
  });

  it("UT-SSRF-001 Public https URL assertScrapeUrlSafe tarafından kabul edilmeli", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "93.184.216.34" }] as any);

    const { assertScrapeUrlSafe } = await loadModule();

    await expect(assertScrapeUrlSafe("https://example.com")).resolves.toBeUndefined();
    expect(dnsLookupMock).toHaveBeenCalledTimes(1);
    expect(dnsLookupMock).toHaveBeenCalledWith("example.com", { all: true, verbatim: true });
  });

  it("UT-SSRF-002 http/https dışı protokol bloklanmalı", async () => {
    const { assertScrapeUrlSafe } = await loadModule();
    await expect(assertScrapeUrlSafe("ftp://example.com/file")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-003 URL içinde credentials bloklanmalı", async () => {
    const { assertScrapeUrlSafe } = await loadModule();
    await expect(assertScrapeUrlSafe("https://user:pass@example.com")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-004 localhost exact hostname bloklanmalı", async () => {
    const { assertScrapeUrlSafe } = await loadModule();
    await expect(assertScrapeUrlSafe("http://localhost:3000")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-005 .internal suffix hostname bloklanmalı", async () => {
    const { assertScrapeUrlSafe } = await loadModule();
    await expect(assertScrapeUrlSafe("https://api.service.internal/path")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-006 IPv4 private 10/8 bloklanmalı", async () => {
    const { assertScrapeUrlSafe } = await loadModule();
    await expect(assertScrapeUrlSafe("http://10.10.10.10")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-007 Loopback 127.0.0.1 bloklanmalı", async () => {
    const { assertScrapeUrlSafe } = await loadModule();

    const err = await assertScrapeUrlSafe("http://127.0.0.1:8000").catch((e) => e);
    expect(err.code).toBe("SSRF_BLOCKED");
  });

  it("UT-SSRF-007A Mock modda loopback scrape URL'ine izin verilmeli", async () => {
    process.env.GOOGLE_PLACES_MOCK = "1";
    const { assertScrapeUrlSafe } = await loadModule();

    await expect(assertScrapeUrlSafe("http://127.0.0.1:8000")).resolves.toBeUndefined();
    await expect(assertScrapeUrlSafe("http://localhost:3000")).resolves.toBeUndefined();
  });

  it("UT-SSRF-008 IPv6 loopback ::1 bloklanmalı", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "::1", family: 6 }] as any);
    const { assertScrapeUrlSafe } = await loadModule();
    const err = await assertScrapeUrlSafe("http://[::1]/").catch((e: any) => e);
    expect(err.code).toBe("SSRF_BLOCKED");
  });

  it("UT-SSRF-009 DNS public hostname private IP'ye çözülürse bloklanmalı", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "192.168.1.5" }] as any);

    const { assertScrapeUrlSafe } = await loadModule();
    await expect(assertScrapeUrlSafe("https://evil.example")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-010 DNS lookup hatasında SSRF_BLOCKED dönmemeli", async () => {
    dnsLookupMock.mockRejectedValue(new Error("ENOTFOUND") as any);

    const { assertScrapeUrlSafe, isSsrfBlockedError } = await loadModule();
    const result = await assertScrapeUrlSafe("https://unknown.example").then(
      () => "ok",
      (error) => error
    );

    expect(result).toBe("ok");
    expect(isSsrfBlockedError(new Error("other"))).toBe(false);
    expect(dnsLookupMock).toHaveBeenCalledTimes(1);
  });

  it("UT-SSRF-011 resolveSafeScrapeUrl güvenli redirect chain'i takip etmeli", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "93.184.216.34" }] as any);
    let callCount = 0;
    (global as any).fetch = jest.fn(async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://b.example" },
        });
      }
      return new Response("ok", { status: 200 });
    });

    const { resolveSafeScrapeUrl } = await loadModule();
    const finalUrl = await resolveSafeScrapeUrl("https://a.example");
    expect(finalUrl).toBe("https://b.example/");
  });

  it("UT-SSRF-012 resolveSafeScrapeUrl redirect ile private host'a giderse bloklamalı", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "93.184.216.34" }] as any);
    (global as any).fetch = jest.fn(async () =>
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data" },
      })
    );

    const { resolveSafeScrapeUrl } = await loadModule();

    await expect(resolveSafeScrapeUrl("https://a.example")).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("UT-SSRF-013 resolveSafeScrapeUrl maxRedirects alt sınır clamp (0)", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as any);
    const { resolveSafeScrapeUrl } = await loadModule();
    const finalUrl = await resolveSafeScrapeUrl("https://a.example", { maxRedirects: -5 });
    expect(finalUrl).toBe("https://a.example");
  });

  it("UT-SSRF-014 resolveSafeScrapeUrl maxRedirects üst sınır clamp (5)", async () => {
    dnsLookupMock.mockResolvedValue([{ address: "93.184.216.34" }] as any);
    let n = 0;
    (global as any).fetch = jest.fn(async () => {
      n++;
      return new Response(null, {
        status: 302,
        headers: { location: `https://chain-${n}.example` },
      });
    });

    const { resolveSafeScrapeUrl } = await loadModule();

    // the code loops until maxRedirects + 1 theoretically, but clamp is 5
    const finalUrl = await resolveSafeScrapeUrl("https://a.example", { maxRedirects: 99 });

    expect((global as any).fetch).toHaveBeenCalledTimes(5);
    expect(finalUrl).toBe("https://chain-5.example/");
  });

  it("UT-SSRF-015 resolveSafeScrapeUrl timeoutMs alt sınır clamp (1000ms)", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-02-26T10:00:00.000Z"));
    dnsLookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }] as any);

    (global as any).fetch = jest.fn(async ({ signal }: any) => {
      return new Promise((resolve, reject) => {
        const onAbort = () => reject(new Error("abort"));
        if (signal?.aborted) return onAbort();
        signal?.addEventListener("abort", onAbort);
      });
    });

    const { resolveSafeScrapeUrl } = await loadModule();
    const start = Date.now();
    const promise = resolveSafeScrapeUrl("https://timeout.example", { maxRedirects: 0, timeoutMs: 1000 }).catch(() => { });

    jest.advanceTimersByTime(1100); // Advance clock by 1100ms
    await promise; // Wait for the promise to settle after timeout

    const duration = Date.now() - start;

    expect(duration).toBeGreaterThanOrEqual(950);
    jest.useRealTimers();
  });

  it("UT-SSRF-016 isPrivateOrLocalIp invalid input için conservative true dönmeli", async () => {
    const { isPrivateOrLocalIp } = await loadModule();
    expect(isPrivateOrLocalIp("not-an-ip")).toBe(true);
  });

  it("UT-SSRF-017 isSsrfBlockedError doğru error tipini ayırt etmeli", async () => {
    const { isSsrfBlockedError, SsrfBlockedError } = await loadModule();
    expect(isSsrfBlockedError(new SsrfBlockedError("x"))).toBe(true);
    expect(isSsrfBlockedError(new Error("x"))).toBe(false);
  });
});
