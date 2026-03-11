import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockAuth = jest.fn();
const mockRedisGet = jest.fn();
const mockRedisSet = jest.fn();

const mockPrisma = {
  searchHistory: {
    findUnique: jest.fn(),
  },
  searchCache: {
    findUnique: jest.fn(),
  },
  searchReport: {
    findUnique: jest.fn(),
  },
  place: {
    findMany: jest.fn(),
  },
  lead: {
    findMany: jest.fn(),
    createMany: jest.fn(),
  },
};

jest.mock("@/auth", () => ({
  auth: (...args: unknown[]) => mockAuth(...args),
}));

jest.mock("@/lib/redis", () => ({
  redis: {
    get: (...args: unknown[]) => mockRedisGet(...args),
    set: (...args: unknown[]) => mockRedisSet(...args),
  },
}));

jest.mock("@/lib/prisma", () => {
  (mockPrisma as any).$executeRaw = jest.fn(async () => undefined);
  (mockPrisma as any).$transaction = jest.fn(async (cb: any) => cb(mockPrisma));
  return { prisma: mockPrisma };
});

import { getSearchHistoryResults } from "../get-search-history-results";

describe("getSearchHistoryResults", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "u1" } });
    mockPrisma.searchHistory.findUnique.mockResolvedValue({
      id: "h1",
      userId: "u1",
      city: "Istanbul",
      keyword: "Kebab",
    });
    mockPrisma.searchCache.findUnique.mockResolvedValue(null);
    mockPrisma.searchReport.findUnique.mockResolvedValue(null);
    mockPrisma.place.findMany.mockResolvedValue([]);
    mockPrisma.lead.findMany.mockResolvedValue([]);
    mockPrisma.lead.createMany.mockResolvedValue({ count: 0 });
    mockRedisSet.mockResolvedValue("OK");
  });

  it("parses {places} payload from cache", async () => {
    mockRedisGet.mockResolvedValueOnce(
      JSON.stringify({ places: [{ place_id: "p1", name: "A" }], nextPageToken: "tok-1" })
    );

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(true);
    expect(result.resolvedFrom).toBe("redis_p1");
    expect(result.results?.places).toHaveLength(1);
    expect(result.results?.nextPageToken).toBe("tok-1");
  });

  it("parses {data} payload from cache", async () => {
    mockRedisGet.mockResolvedValueOnce(
      JSON.stringify({ data: [{ place_id: "p1", name: "A" }], nextPageToken: "tok-2" })
    );

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(true);
    expect(result.results?.places).toHaveLength(1);
    expect(result.results?.nextPageToken).toBe("tok-2");
  });

  it("parses array payload from cache", async () => {
    mockRedisGet.mockResolvedValueOnce(
      JSON.stringify([{ place_id: "p1", name: "A" }, { place_id: "p2", name: "B" }])
    );

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(true);
    expect(result.results?.places).toHaveLength(2);
    expect(result.results?.nextPageToken).toBeUndefined();
  });

  it("falls back to deep list cache when p1 payload is empty", async () => {
    mockRedisGet.mockImplementation(async (key: string) => {
      if (key.includes(":p1")) return JSON.stringify({ places: [] });
      if (key.startsWith("search:list:data:global:")) {
        return JSON.stringify({
          places: [{ place_id: "d1", name: "D1" }, { place_id: "d2", name: "D2" }],
          pageSize: 1,
        });
      }
      return null;
    });

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(true);
    expect(result.resolvedFrom).toBe("deep_list_cache");
    expect(result.results?.places).toHaveLength(1);
    expect(result.results?.nextPageToken).toBe("deep:1");
  });

  it("prefetches one extra deep page when deep next token is cached", async () => {
    mockRedisGet.mockImplementation(async (key: string) => {
      if (key.includes(":deep:p1")) {
        return JSON.stringify({
          places: [{ place_id: "p1", name: "A" }],
          nextPageToken: "deep:60",
        });
      }
      if (key.includes(":deep:deep:60")) {
        return JSON.stringify({
          places: [{ place_id: "p2", name: "B" }],
          nextPageToken: "deep:120",
        });
      }
      return null;
    });

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(true);
    expect(result.results?.places).toHaveLength(2);
    expect(result.results?.nextPageToken).toBe("deep:120");
  });

  it("falls back to search report snapshot when p1/deep cache are missing", async () => {
    mockRedisGet.mockResolvedValue(null);
    mockPrisma.searchReport.findUnique.mockResolvedValue({
      snapshot: {
        version: 1,
        mapPoints: [{ placeId: "s1", name: "Snapshot Place", lat: 41, lng: 29 }],
      },
    });

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(true);
    expect(result.resolvedFrom).toBe("search_report");
    expect(result.results?.places).toHaveLength(1);
  });

  it("returns expired when no source can resolve results", async () => {
    mockRedisGet.mockResolvedValue(null);
    mockPrisma.searchCache.findUnique.mockResolvedValue(null);
    mockPrisma.searchReport.findUnique.mockResolvedValue(null);

    const result = await getSearchHistoryResults("h1");
    expect(result.success).toBe(false);
    expect(result.expired).toBe(true);
    expect(result.resolvedFrom).toBe("none");
  });
});
