import { describe, it, expect, jest, beforeEach } from "@jest/globals";

jest.mock("@/auth", () => ({ auth: jest.fn() }));

jest.mock("@/lib/redis", () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    incr: jest.fn(),
    expire: jest.fn(),
  },
}));

jest.mock("@/lib/traffic-control", () => ({
  acquireLock: jest.fn(() => Promise.resolve("mock-token")),
  releaseLock: jest.fn(),
  waitForValue: jest.fn(() => Promise.resolve(null)),
}));

jest.mock("@/lib/gateway/google-places", () => ({
  googlePlacesGateway: {
    searchText: jest.fn(),
    scanCity: jest.fn(),
  },
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    creditTransaction: {
      create: jest.fn(),
    },
    searchHistory: {
      create: jest.fn(),
    },
    place: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    lead: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      upsert: jest.fn(),
    },
    searchCache: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };
  (prisma as any).$executeRaw = jest.fn(async () => undefined);
  (prisma as any).$transaction = jest.fn((cb: any) => cb(prisma));
  return { prisma };
});

import { redis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { googlePlacesGateway } from "@/lib/gateway/google-places";
import { searchPlacesInternal } from "../search-places";

describe("negative cache", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (redis.incr as any).mockResolvedValue(1);
    (redis.expire as any).mockResolvedValue(1);
    (redis.set as any).mockResolvedValue("OK");
    (redis.del as any).mockResolvedValue(1);

    (prisma.user.findUnique as any).mockResolvedValue({
      id: "u1",
      credits: 100,
      subscriptionTier: "PRO",
    });
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.creditTransaction.create as any).mockResolvedValue(null);
    (prisma.searchHistory.create as any).mockResolvedValue(null);
    (prisma.searchCache.findUnique as any).mockResolvedValue(null);
    (prisma.searchCache.upsert as any).mockResolvedValue(null);
    (prisma.place.findMany as any).mockResolvedValue([]);
    (prisma.lead.findMany as any).mockResolvedValue([]);
    (prisma.lead.createMany as any).mockResolvedValue({ count: 0 });
  });

  it("returns empty immediately when negative cache is present", async () => {
    (redis.get as any).mockImplementation(async (key: string) => {
      if (key.startsWith("search:negative:global:istanbul:kebab")) return "1";
      return null;
    });

    const result = await searchPlacesInternal("Istanbul", "Kebab", undefined, undefined, "u1", false);

    expect(Array.isArray(result.places)).toBe(true);
    expect(result.places).toHaveLength(0);
    expect(googlePlacesGateway.searchText).not.toHaveBeenCalled();
  });

  it("stores negative cache when search returns zero results", async () => {
    (redis.get as any).mockResolvedValue(null);
    (googlePlacesGateway.searchText as any).mockResolvedValue({
      places: [],
      nextPageToken: undefined,
    });

    await searchPlacesInternal("Istanbul", "Kebab", undefined, undefined, "u1", false);

    const negativeCacheCall = (redis.set as any).mock.calls.find(
      (call: any[]) =>
        call[0] === "search:negative:global:istanbul:kebab" &&
        call[1] === "1" &&
        call[2] === "EX"
    );

    expect(negativeCacheCall).toBeDefined();
    expect(typeof negativeCacheCall[3]).toBe("number");
    expect(negativeCacheCall[3]).toBeGreaterThanOrEqual(60);
  });
});
