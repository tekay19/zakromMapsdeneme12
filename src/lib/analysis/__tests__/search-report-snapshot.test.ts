import { describe, expect, it } from "@jest/globals";
import { buildSearchReportSnapshotV1, extractOpportunityScore } from "../search-report-snapshot";
import type { PlaceResult } from "@/lib/types";

describe("search-report-snapshot", () => {
  it("builds snapshot totals and distributions", () => {
    const results: PlaceResult[] = [
      {
        place_id: "p1",
        name: "Cafe One",
        rating: 4.7,
        user_ratings_total: 100,
        website: "https://example.com",
        formatted_phone_number: "+1 555 111",
        location: { latitude: 41.0, longitude: 29.0 },
      },
      {
        place_id: "p2",
        name: "Cafe Two",
        rating: 3.4,
        user_ratings_total: 25,
        location: { latitude: 41.1, longitude: 29.1 },
      },
      {
        place_id: "p3",
        name: "Cafe Three",
        rating: 2.5,
        user_ratings_total: 10,
        website: "https://example.org",
        phones: ["+1 555 999"],
        location: { latitude: 41.2, longitude: 29.2 },
      },
    ];

    const snapshot = buildSearchReportSnapshotV1({
      city: "Istanbul",
      keyword: "cafe",
      results,
    });

    expect(snapshot.version).toBe(1);
    expect(snapshot.query.city).toBe("Istanbul");
    expect(snapshot.query.keyword).toBe("cafe");
    expect(snapshot.totals.businessCount).toBe(3);
    expect(snapshot.totals.totalReviews).toBe(135);
    expect(snapshot.totals.withWebsite).toBe(2);
    expect(snapshot.totals.withPhone).toBe(2);
    expect(snapshot.mapPoints).toHaveLength(3);
    expect(snapshot.scatterPoints).toHaveLength(3);
    expect(snapshot.qualityLeaderboard.length).toBeGreaterThan(0);
    expect(snapshot.qualityLeaderboard[0]).toHaveProperty("opportunityGapScore");
    expect(snapshot.strategy.swotDetailed.opportunities.length).toBeGreaterThanOrEqual(2);
    expect(extractOpportunityScore(snapshot)).not.toBeNull();

    const bucket = snapshot.ratingDistribution.find((item) => item.name === "4-5");
    expect(bucket?.count).toBe(1);
  });

  it("sorts quality leaderboard by opportunity score first", () => {
    const results: PlaceResult[] = [
      {
        place_id: "a",
        name: "A",
        rating: 4.8,
        user_ratings_total: 8,
        website: "https://a.com",
        location: { latitude: 41, longitude: 29 },
      },
      {
        place_id: "b",
        name: "B",
        rating: 3.2,
        user_ratings_total: 240,
        location: { latitude: 41.1, longitude: 29.1 },
      },
      {
        place_id: "c",
        name: "C",
        rating: 3.9,
        user_ratings_total: 180,
        location: { latitude: 41.2, longitude: 29.2 },
      },
    ];

    const snapshot = buildSearchReportSnapshotV1({
      city: "Istanbul",
      keyword: "restaurant",
      results,
    });

    expect(snapshot.qualityLeaderboard[0]?.placeId).toBe("b");
    expect(snapshot.qualityLeaderboard[0]?.opportunityGapScore).toBeGreaterThanOrEqual(
      snapshot.qualityLeaderboard[1]?.opportunityGapScore || 0
    );
  });

  it("returns safe defaults for empty results", () => {
    const snapshot = buildSearchReportSnapshotV1({
      city: "Ankara",
      keyword: "gym",
      results: [],
    });

    expect(snapshot.totals.businessCount).toBe(0);
    expect(snapshot.totals.totalReviews).toBe(0);
    expect(snapshot.totals.avgRating).toBe(0);
    expect(snapshot.mapPoints).toHaveLength(0);
    expect(snapshot.scatterPoints).toHaveLength(0);
    expect(snapshot.qualityLeaderboard).toHaveLength(0);
    expect(snapshot.strategy.saturation.description).toBe("Veri yok");
  });
});
