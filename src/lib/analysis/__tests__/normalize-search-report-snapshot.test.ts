import { describe, expect, it } from "@jest/globals";
import { normalizeSearchReportSnapshot } from "../normalize-search-report-snapshot";

describe("normalize-search-report-snapshot", () => {
  it("fills missing v2 fields for legacy v1 snapshots", () => {
    const legacy = {
      version: 1,
      query: { city: "Istanbul", keyword: "kafe" },
      totals: {
        businessCount: 1,
        totalReviews: 50,
        avgRating: 3.4,
        withPhone: 0,
        withWebsite: 0,
      },
      ratingDistribution: [],
      scatterPoints: [{ x: 3.4, y: 50, z: 1, name: "Legacy Cafe" }],
      mapPoints: [],
      strategy: {
        opportunityScore: {
          score: 65,
          level: "HIGH",
          breakdown: {
            demandScore: 60,
            competitionScore: 40,
            digitalGapScore: 70,
          },
        },
        saturation: {
          score: 40,
          level: "MODERATE",
          description: "Dengeli",
        },
        digitalMaturity: {
          score: 30,
          websitePercentage: 0,
          socialPercentage: 0,
          level: "UNDERSERVED",
        },
        swot: {
          strengths: ["Talep var"],
          weaknesses: ["Web yok"],
          opportunities: ["SEO paketi"],
          threats: ["Rakip fazla"],
        },
        actionPlan: [],
      },
      generatedAt: "2026-02-10T10:00:00.000Z",
    };

    const normalized = normalizeSearchReportSnapshot(legacy);
    expect(normalized).not.toBeNull();
    expect(normalized?.qualityLeaderboard.length).toBeGreaterThan(0);
    expect(normalized?.strategy.swotDetailed.opportunities.length).toBeGreaterThanOrEqual(2);
    expect(normalized?.strategy.quadrantScores.opportunities).toBeGreaterThanOrEqual(0);
  });
});
