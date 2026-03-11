import { describe, expect, it } from "@jest/globals";
import { buildQualityLeaderboard, generateMarketStrategy } from "../strategy-engine";
import type { PlaceResult } from "@/lib/types";

function sampleResults(): PlaceResult[] {
  return [
    {
      place_id: "p1",
      name: "Cafe Alpha",
      rating: 4.6,
      user_ratings_total: 120,
      website: "https://alpha.example",
      formatted_phone_number: "+90 555 111 11 11",
      socials: { instagram: "https://instagram.com/alpha" },
      location: { latitude: 41, longitude: 29 },
    },
    {
      place_id: "p2",
      name: "Cafe Beta",
      rating: 3.2,
      user_ratings_total: 260,
      location: { latitude: 41.1, longitude: 29.1 },
    },
    {
      place_id: "p3",
      name: "Cafe Gamma",
      rating: 4.1,
      user_ratings_total: 40,
      formatted_phone_number: "+90 555 222 22 22",
      location: { latitude: 41.2, longitude: 29.2 },
    },
  ];
}

describe("strategy-engine", () => {
  it("produces scored SWOT items with evidence and actions", () => {
    const strategy = generateMarketStrategy(sampleResults());

    expect(strategy.swotDetailed.strengths.length).toBeGreaterThanOrEqual(2);
    expect(strategy.swotDetailed.weaknesses.length).toBeGreaterThanOrEqual(2);
    expect(strategy.swotDetailed.opportunities.length).toBeGreaterThanOrEqual(2);
    expect(strategy.swotDetailed.threats.length).toBeGreaterThanOrEqual(2);

    const allItems = [
      ...strategy.swotDetailed.strengths,
      ...strategy.swotDetailed.weaknesses,
      ...strategy.swotDetailed.opportunities,
      ...strategy.swotDetailed.threats,
    ];
    for (const item of allItems) {
      expect(item.evidence.length).toBeGreaterThan(5);
      expect(item.action.length).toBeGreaterThan(5);
      expect(item.score).toBeGreaterThanOrEqual(0);
      expect(item.score).toBeLessThanOrEqual(100);
    }
  });

  it("builds quality leaderboard ordered by opportunity score", () => {
    const leaderboard = buildQualityLeaderboard(sampleResults(), 10);
    expect(leaderboard.length).toBe(3);
    expect(leaderboard[0].opportunityGapScore).toBeGreaterThanOrEqual(leaderboard[1].opportunityGapScore);
    expect(["HIZLI_KAZANC", "ITIBAR_REHAB", "DIJITAL_BOSLUK"]).toContain(leaderboard[0].tag);
  });
});
