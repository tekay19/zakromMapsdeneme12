import { beforeEach, describe, expect, it, jest } from "@jest/globals";
const ORIGINAL_ENV = { ...process.env };

jest.mock("@/lib/prisma", () => ({
  prisma: {
    place: {
      update: jest.fn(),
    },
  },
}));

jest.mock("@/lib/email-validator", () => ({
  validateEmails: jest.fn(),
  matchesWebsiteDomain: jest.requireActual("@/lib/email-validator").matchesWebsiteDomain,
}));

jest.mock("@/lib/redis", () => ({
  redis: {
    get: jest.fn(async () => null),
    set: jest.fn(async () => "OK"),
  },
}));

jest.mock("@/lib/scraper/metrics", () => ({
  recordScraperKpiEvent: jest.fn(async () => undefined),
}));

import { prisma } from "@/lib/prisma";
import { validateEmails } from "@/lib/email-validator";
import { recordScraperKpiEvent } from "@/lib/scraper/metrics";
import { scrapeAndPersistPlace } from "@/lib/worker/scrape-place";

describe("scrapeAndPersistPlace", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...ORIGINAL_ENV };
    (prisma.place.update as any).mockResolvedValue({});
    (validateEmails as any).mockResolvedValue([]);
  });

  it("records KPI for failed scrape completion", async () => {
    const scraper = {
      scrapeWebsite: jest.fn(async () => ({
        ok: false,
        emails: [],
        socials: {},
        pagesVisited: 0,
        durationMs: 120,
        retryable: false,
        failureCode: "HTTP_4XX" as const,
        failureMessage: "Forbidden",
        fromCache: false,
        status: "FAILED" as const,
        costEstimateUsd: 0.01,
        provider: "legacy",
      })),
    };

    await scrapeAndPersistPlace({
      placeId: "p-1",
      website: "https://blocked.co",
      scraper: scraper as any,
      minEmailScore: 40,
    });

    expect(recordScraperKpiEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "legacy",
        foundEmailCount: 0,
        validEmailCount: 0,
        estimatedCostUsd: 0.01,
      }),
    );
  });

  it("passes evidence to validator and records success KPI", async () => {
    const scraper = {
      scrapeWebsite: jest.fn(async () => ({
        ok: true,
        emails: ["team@acme.co"],
        socials: {},
        emailEvidence: {
          "team@acme.co": ["mailto", "contact_page_bonus"],
        },
        pagesVisited: 2,
        durationMs: 210,
        retryable: false,
        failureCode: null,
        failureMessage: null,
        fromCache: false,
        status: "COMPLETED" as const,
        costEstimateUsd: 0.02,
        provider: "legacy",
      })),
    };
    (validateEmails as any).mockResolvedValue([
      {
        email: "team@acme.co",
        score: 92,
      },
    ]);

    await scrapeAndPersistPlace({
      placeId: "p-2",
      website: "https://acme.co",
      scraper: scraper as any,
      minEmailScore: 40,
    });

    expect(validateEmails).toHaveBeenCalledWith(
      ["team@acme.co"],
      "https://acme.co",
      40,
      { "team@acme.co": ["mailto", "contact_page_bonus"] },
    );
    expect(recordScraperKpiEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "legacy",
        foundEmailCount: 1,
        validEmailCount: 1,
        estimatedCostUsd: 0.02,
      }),
    );
  });

  it("marks extraction as failed when no valid email survives validation", async () => {
    const scraper = {
      scrapeWebsite: jest.fn(async () => ({
        ok: true,
        emails: ["team@acme.co"],
        socials: { linkedin: "https://linkedin.com/company/acme" },
        emailEvidence: {
          "team@acme.co": ["visible_text"],
        },
        pagesVisited: 1,
        durationMs: 150,
        retryable: false,
        failureCode: null,
        failureMessage: null,
        fromCache: false,
        status: "COMPLETED" as const,
        costEstimateUsd: 0.01,
        provider: "legacy",
      })),
    };
    (validateEmails as any).mockResolvedValue([]);

    const result = await scrapeAndPersistPlace({
      placeId: "p-2b",
      website: "https://acme.co",
      scraper: scraper as any,
      minEmailScore: 40,
    });

    expect(result.outcome.ok).toBe(false);
    expect(result.outcome.failureCode).toBe("NO_VALID_EMAIL");
    expect(prisma.place.update as any).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          scrapeStatus: "FAILED",
          scrapeFailureCode: "NO_VALID_EMAIL",
        }),
      }),
    );
  });

  it("uses social fallback scraping to collect additional emails", async () => {
    process.env.SCRAPE_SOCIAL_FALLBACK_ENABLED = "true";
    process.env.SCRAPE_SOCIAL_FALLBACK_TARGET_EMAILS = "2";
    process.env.SCRAPE_SOCIAL_FALLBACK_MAX_URLS = "2";

    const scraper = {
      scrapeWebsite: jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          emails: [],
          socials: {
            linkedin: "https://linkedin.com/company/acme",
          },
          emailEvidence: {},
          pagesVisited: 1,
          durationMs: 130,
          retryable: false,
          failureCode: null,
          failureMessage: null,
          fromCache: false,
          status: "COMPLETED" as const,
          costEstimateUsd: 0.01,
          provider: "legacy",
        })
        .mockResolvedValueOnce({
          ok: true,
          emails: ["dm@acme.co"],
          socials: {},
          emailEvidence: {
            "dm@acme.co": ["visible_text"],
          },
          pagesVisited: 1,
          durationMs: 90,
          retryable: false,
          failureCode: null,
          failureMessage: null,
          fromCache: false,
          status: "COMPLETED" as const,
          costEstimateUsd: 0.005,
          provider: "legacy",
        }),
    };

    (validateEmails as any).mockResolvedValue([
      {
        email: "dm@acme.co",
        score: 88,
      },
    ]);

    const result = await scrapeAndPersistPlace({
      placeId: "p-3",
      website: "https://acme.co",
      scraper: scraper as any,
      minEmailScore: 40,
    });

    expect(scraper.scrapeWebsite).toHaveBeenCalledTimes(2);
    expect(scraper.scrapeWebsite).toHaveBeenNthCalledWith(1, "https://acme.co");
    expect(scraper.scrapeWebsite).toHaveBeenNthCalledWith(2, "https://linkedin.com/company/acme");
    expect(validateEmails).toHaveBeenCalledWith(
      ["dm@acme.co"],
      "https://acme.co",
      40,
      { "dm@acme.co": ["visible_text"] },
    );
    expect(result.emails).toEqual(["dm@acme.co"]);
  });

  it("uses search fallback for website-backed places and keeps only website-matching emails", async () => {
    process.env.SCRAPE_SEARCH_FALLBACK_ENABLED = "true";
    process.env.SCRAPE_SEARCH_FALLBACK_TARGET_EMAILS = "1";
    process.env.SCRAPE_SEARCH_FALLBACK_MAX_QUERIES = "2";

    const scraper = {
      scrapeWebsite: jest.fn(async () => ({
        ok: true,
        emails: [],
        socials: {},
        emailEvidence: {},
        diagnostics: { proxyMode: "outbound_proxy_url" },
        pagesVisited: 2,
        durationMs: 180,
        retryable: false,
        failureCode: null,
        failureMessage: null,
        fromCache: false,
        status: "COMPLETED" as const,
        costEstimateUsd: 0.02,
        provider: "python",
      })),
      searchFallback: jest
        .fn()
        .mockResolvedValueOnce({
          emails: ["info@directory-listing.test", "gurselpasa@galaksicimnastik.com"],
          socials: {},
          emailEvidence: {
            "info@directory-listing.test": ["search_result_snippet"],
            "gurselpasa@galaksicimnastik.com": ["search_result_page"],
          },
          providersUsed: ["duckduckgo", "ddg_deep_scrape"],
          durationMs: 95,
          pagesVisited: 2,
        })
        .mockResolvedValueOnce({
          emails: ["suleymandemirel@galaksicimnastik.com"],
          socials: {},
          emailEvidence: {
            "suleymandemirel@galaksicimnastik.com": ["google_search_result"],
          },
          providersUsed: ["google_playwright"],
          durationMs: 105,
          pagesVisited: 1,
        }),
    };

    (validateEmails as any).mockResolvedValue([
      { email: "gurselpasa@galaksicimnastik.com", score: 90 },
      { email: "suleymandemirel@galaksicimnastik.com", score: 88 },
    ]);

    const result = await scrapeAndPersistPlace({
      placeId: "p-4",
      placeName: "Galaksi Cimnastik Spor Akademi",
      placeAddress: "Gürselpaşa, Seyhan/Adana, Türkiye",
      website: "https://www.galaksicimnastik.com/",
      scraper: scraper as any,
      minEmailScore: 40,
    });

    expect(scraper.searchFallback).toHaveBeenCalledTimes(2);
    expect(scraper.searchFallback).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("site:galaksicimnastik.com"),
    );
    expect(validateEmails).toHaveBeenCalledWith(
      ["gurselpasa@galaksicimnastik.com", "suleymandemirel@galaksicimnastik.com"],
      "https://www.galaksicimnastik.com/",
      40,
      {
        "gurselpasa@galaksicimnastik.com": ["search_result_page"],
        "suleymandemirel@galaksicimnastik.com": ["google_search_result"],
      },
    );
    expect(result.emails).toEqual([
      "gurselpasa@galaksicimnastik.com",
      "suleymandemirel@galaksicimnastik.com",
    ]);
  });
});
