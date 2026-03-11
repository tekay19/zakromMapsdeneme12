import { describe, expect, it, jest } from "@jest/globals";
import { resolveSearchHistoryResultCount } from "@/lib/search/history-count-backfill";

describe("resolveSearchHistoryResultCount", () => {
  it("resolves placeholder 999 to actual count from p1 cache", async () => {
    const redisGet = jest.fn(async (key: string) => {
      if (key.includes(":std:p1") || key.includes(":deep:p1")) {
        return JSON.stringify({ places: [{ place_id: "p1" }, { place_id: "p2" }, { place_id: "p3" }] });
      }
      return null;
    });

    const result = await resolveSearchHistoryResultCount(
      { id: "h1", userId: "u1", city: "Istanbul", keyword: "Kebab" },
      {
        redisGet,
        findSearchCacheByKey: async () => null,
        findSearchReportSnapshotByHistoryId: async () => null,
      }
    );

    expect(result).toEqual({ count: 3, resolvedFrom: "p1_cache" });
  });

  it("resolves placeholder 0 to actual count from deep list cache", async () => {
    const redisGet = jest.fn(async (key: string) => {
      if (key.startsWith("search:list:data:global:")) {
        return JSON.stringify({
          places: [{ place_id: "d1" }, { place_id: "d2" }, { place_id: "d3" }, { place_id: "d4" }],
          pageSize: 2,
        });
      }
      return null;
    });

    const result = await resolveSearchHistoryResultCount(
      { id: "h1", userId: "u1", city: "Istanbul", keyword: "Kebab" },
      {
        redisGet,
        findSearchCacheByKey: async () => null,
        findSearchReportSnapshotByHistoryId: async () => null,
      }
    );

    expect(result).toEqual({ count: 4, resolvedFrom: "deep_list_cache" });
  });

  it("resolves from deep query index when cache payload is missing", async () => {
    const result = await resolveSearchHistoryResultCount(
      { id: "h1", userId: "u1", city: "Istanbul", keyword: "Kebab" },
      {
        redisGet: async () => null,
        findSearchCacheByKey: async () => null,
        findSearchReportSnapshotByHistoryId: async () => null,
        findDeepQueryIndexByKey: async () => ({
          placeIds: ["d1", "d2", "d3", "d4", "d5"],
          expiresAt: new Date(Date.now() + 60_000),
        }),
      }
    );

    expect(result).toEqual({ count: 5, resolvedFrom: "deep_query_index" });
  });

  it("returns unresolved when no source exists", async () => {
    const result = await resolveSearchHistoryResultCount(
      { id: "h1", userId: "u1", city: "Istanbul", keyword: "Kebab" },
      {
        redisGet: async () => null,
        findSearchCacheByKey: async () => null,
        findSearchReportSnapshotByHistoryId: async () => null,
      }
    );

    expect(result).toEqual({ count: null, resolvedFrom: "none" });
  });
});
