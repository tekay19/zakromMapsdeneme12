import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    searchHistory: {
      count: jest.fn(),
    },
    lead: {
      findMany: jest.fn(),
    },
    searchReport: {
      findMany: jest.fn(),
    },
  };
  (prisma as any).$transaction = jest.fn(async (cb: any) => cb({
    ...prisma,
    $executeRaw: jest.fn(async () => undefined),
  }));
  return { prisma };
});

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAnalyticsSummary } from "../get-analytics-summary";

describe("getAnalyticsSummary fallback", () => {
  const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue({ subscriptionTier: "FREE" });
    (prisma.searchHistory.count as any).mockResolvedValue(7);
    (prisma.lead.findMany as any).mockResolvedValue([]);
  });

  afterEach(() => {
    warnSpy.mockClear();
  });

  it("returns safe summary when SearchReport table is missing", async () => {
    (prisma.searchReport.findMany as any).mockRejectedValue({
      code: "P2021",
      message: "The table `public.SearchReport` does not exist in the current database.",
    });

    const result = await getAnalyticsSummary();

    expect(result.totalSearches).toBe(7);
    expect(result.totalReports).toBe(0);
    expect(result.readyReports).toBe(0);
    expect(result.schemaReady).toBe(false);
    expect(result.schemaWarning).toContain("migration");
    expect(result.scrapeMetrics.successRate).toBe(0);
  });
});
