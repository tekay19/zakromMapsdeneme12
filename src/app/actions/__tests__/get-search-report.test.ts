import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    searchReport: {
      findFirst: jest.fn(),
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
import { getSearchReport } from "../get-search-report";

describe("getSearchReport fallback", () => {
  const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
  });

  it("throws a user-friendly message when the SearchReport table is missing", async () => {
    (prisma.searchReport.findFirst as any).mockRejectedValue({
      code: "P2021",
      message: "The table `public.SearchReport` does not exist in the current database.",
    });

    await expect(getSearchReport("report-1")).rejects.toThrow(
      "The report system is being updated. A database migration is required."
    );
    expect(warnSpy).toHaveBeenCalled();
  });

  it("normalizes legacy snapshot payloads to include new report fields", async () => {
    (prisma.searchReport.findFirst as any).mockResolvedValue({
      id: "report-legacy",
      searchHistoryId: "history-1",
      status: "READY",
      reportVersion: 1,
      createdAt: new Date("2026-02-10T10:00:00.000Z"),
      updatedAt: new Date("2026-02-10T10:00:00.000Z"),
      errorReason: null,
      snapshot: {
        version: 1,
        query: { city: "Istanbul", keyword: "cafe" },
        totals: { businessCount: 2, totalReviews: 120, avgRating: 4.1, withPhone: 1, withWebsite: 0 },
        ratingDistribution: [],
        scatterPoints: [{ x: 3.4, y: 80, z: 1, name: "Legacy A" }],
        mapPoints: [],
        strategy: {
          opportunityScore: {
            score: 62,
            level: "HIGH",
            breakdown: { demandScore: 60, competitionScore: 45, digitalGapScore: 72 },
          },
          saturation: { score: 45, level: "MODERATE", description: "Balanced Market" },
          digitalMaturity: { score: 31, websitePercentage: 12, socialPercentage: 8, level: "GROWING" },
          swot: {
            strengths: ["Demand exists"],
            weaknesses: ["Digital gap"],
            opportunities: ["Quick win"],
            threats: ["Competition"],
          },
          actionPlan: [],
        },
        generatedAt: "2026-02-10T10:00:00.000Z",
      },
      searchHistory: {
        city: "Istanbul",
        keyword: "cafe",
      },
    });

    const report = await getSearchReport("report-legacy");
    expect(report.snapshot).not.toBeNull();
    expect(report.snapshot?.qualityLeaderboard.length).toBeGreaterThanOrEqual(1);
    expect(report.snapshot?.strategy.swotDetailed.opportunities.length).toBeGreaterThanOrEqual(2);
    expect(report.snapshot?.strategy.quadrantScores.opportunities).toBeGreaterThanOrEqual(0);
  });
});
