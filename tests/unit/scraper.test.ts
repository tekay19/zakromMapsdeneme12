import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/lib/security/ssrf", () => ({
    resolveSafeScrapeUrl: jest.fn(async (url: string) => url),
    isSsrfBlockedError: jest.fn(() => false),
}));

jest.mock("@/lib/scraper/trace", () => ({
    logScraperTrace: jest.fn(),
}));

jest.mock("@/lib/redis", () => ({
    redis: {
        get: jest.fn(),
        set: jest.fn(),
    },
}));

jest.mock("@/lib/traffic-control", () => ({
    withInflightLimiter: jest.fn(async (_key: string, _max: number, _ttl: number, work: () => Promise<any>) => work()),
}));

import { redis } from "@/lib/redis";
import { Scraper, classifyScraperException } from "@/lib/scraper";
import { withInflightLimiter } from "@/lib/traffic-control";

describe("Scraper outcome mapping", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (redis.get as any).mockResolvedValue(null);
        (redis.set as any).mockResolvedValue("OK");
    });

    it("classifies timeout errors as retryable NETWORK_TIMEOUT", () => {
        const classified = classifyScraperException(new Error("The operation timed out"));
        expect(classified.code).toBe("NETWORK_TIMEOUT");
        expect(classified.retryable).toBe(true);
    });

    it("does not misclassify unrelated dns wording as DNS_ERROR", () => {
        const classified = classifyScraperException(new Error("dns cache warmup failed"));
        expect(classified.code).toBe("UNKNOWN");
        expect(classified.retryable).toBe(true);
    });

    it("classifies connection failures as SERVICE_UNAVAILABLE", () => {
        const classified = classifyScraperException(new Error("Cannot connect to host api.example.test"));
        expect(classified.code).toBe("SERVICE_UNAVAILABLE");
        expect(classified.retryable).toBe(true);
    });

    it("classifies robots denial as non-retryable", () => {
        const classified = classifyScraperException(new Error("Blocked by robots policy"));
        expect(classified.code).toBe("ROBOTS_DENIED");
        expect(classified.retryable).toBe(false);
    });

    it("returns cached result when extraction cache exists", async () => {
        (redis.get as any).mockResolvedValue(
            JSON.stringify({
                ok: true,
                emails: ["info@acme.com"],
                socials: {},
                metaTitle: "Acme",
                metaDescription: "",
                pagesVisited: 1,
                durationMs: 120,
                retryable: false,
                failureCode: null,
                failureMessage: null,
                fromCache: false,
                status: "COMPLETED",
            })
        );

        const scraper = new Scraper();
        const result = await scraper.scrapeWebsite("https://acme.test");

        expect(result.ok).toBe(true);
        expect(result.fromCache).toBe(true);
        expect(result.emails).toEqual(["info@acme.com"]);
    });

    it("maps python non-ok payload to FAILED with proper failure code", async () => {
        const fetchSpy = jest.spyOn(global, "fetch" as any).mockResolvedValue({
            ok: true,
            json: async () => ({
                ok: false,
                emails: [],
                socials: {},
                pagesVisited: 1,
                durationMs: 42,
                error: {
                    code: "HTTP_4XX",
                    message: "Access denied",
                    retryable: false,
                },
            }),
        } as any);

        const scraper = new Scraper();
        const result = await scraper.scrapeWebsite("https://forbidden.test");

        expect(result.ok).toBe(false);
        expect(result.status).toBe("FAILED");
        expect(result.failureCode).toBe("HTTP_4XX");
        expect(result.retryable).toBe(false);

        fetchSpy.mockRestore();
    });

    it("persists successful scrape result in cache", async () => {
        const fetchSpy = jest.spyOn(global, "fetch" as any).mockResolvedValue({
            ok: true,
            json: async () => ({
                ok: true,
                emails: ["sales@acme.com", "sales@acme.com"],
                socials: { instagram: "https://instagram.com/acme" },
                metaTitle: "Acme",
                metaDescription: "Acme Desc",
                pagesVisited: 2,
                durationMs: 180,
            }),
        } as any);

        const scraper = new Scraper();
        const result = await scraper.scrapeWebsite("https://acme.test");

        expect(result.ok).toBe(true);
        expect(result.fromCache).toBe(false);
        expect(result.status).toBe("COMPLETED");
        expect(result.emails).toEqual(["sales@acme.com"]);
        expect((redis.set as any).mock.calls.length).toBeGreaterThan(0);

        fetchSpy.mockRestore();
    });

    it("chains global and domain inflight limiters", async () => {
        process.env.SCRAPER_GLOBAL_MAX_CONCURRENCY = "11";
        process.env.SCRAPER_DOMAIN_MAX_CONCURRENCY = "3";

        const provider = {
            name: "test-provider",
            scrapeWebsite: jest.fn(async () => ({
                ok: true,
                emails: ["ops@acme.co"],
                socials: {},
                pagesVisited: 1,
                durationMs: 50,
                retryable: false,
                failureCode: null,
                failureMessage: null,
                status: "COMPLETED" as const,
            })),
            scanRegion: jest.fn(async () => []),
            scrapePlaceDetails: jest.fn(async () => ({
                website: null,
                phone: null,
                address: null,
                url: null,
                placeId: null,
            })),
        };

        const scraper = new Scraper(provider as any);
        const result = await scraper.scrapeWebsite("https://acme.co");

        expect(result.ok).toBe(true);
        const limiterMock = withInflightLimiter as unknown as jest.Mock;
        expect(limiterMock).toHaveBeenCalledTimes(2);
        expect(limiterMock.mock.calls[0]?.[0]).toBe("extract:global:inflight");
        expect(limiterMock.mock.calls[0]?.[1]).toBe(11);
        expect(String(limiterMock.mock.calls[1]?.[0])).toContain("extract:domain:inflight:acme.co");
        expect(limiterMock.mock.calls[1]?.[1]).toBe(3);
    });
});
