import { describe, it, expect, jest, beforeEach } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
  handlers: { GET: jest.fn(), POST: jest.fn() },
  signIn: jest.fn(),
  signOut: jest.fn(),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    creditTransaction: {
      create: jest.fn(),
    },
    searchHistory: {
      create: jest.fn(),
    },
    place: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
    lead: {
      upsert: jest.fn(),
      findMany: jest.fn(),
      createMany: jest.fn(),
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

jest.mock("@/lib/redis", () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    publish: jest.fn(),
    incr: jest.fn(),
    pexpire: jest.fn(),
    pttl: jest.fn(),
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

jest.mock("@/lib/gateway/scraper-gateway", () => ({
  scraperGateway: {
    scanRegion: jest.fn(),
  },
}));

import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { googlePlacesGateway } from "@/lib/gateway/google-places";
import { scraperGateway } from "@/lib/gateway/scraper-gateway";
import { searchPlacesInternal } from "../search-places";

function makePlaces(n: number) {
  return Array.from({ length: n }).map((_, i) => ({
    place_id: `p-${i + 1}`,
    name: `Place ${i + 1}`,
    formatted_address: `Addr ${i + 1}`,
    rating: 4.2,
    user_ratings_total: 20,
    location: { latitude: 41.0, longitude: 29.0 },
    types: ["establishment"],
  }));
}

describe("Explore pagination silent fallback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DEEP_SEARCH_PAGE_SIZE = "60";
    process.env.EXPLORE_PAGE_LOAD_CREDITS = "25";

    (prisma.user.findUnique as any).mockResolvedValue({
      id: "u1",
      credits: 2,
      subscriptionTier: "FREE",
    });
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.creditTransaction.create as any).mockResolvedValue(null);
    (prisma.searchCache.findUnique as any).mockResolvedValue(null);
    (prisma.searchCache.upsert as any).mockResolvedValue(null);
    (prisma.place.findMany as any).mockResolvedValue([]);
    (prisma.place.upsert as any).mockImplementation((args: any) =>
      Promise.resolve({
        id: `db-${args.create.googleId}`,
        googleId: args.create.googleId,
        name: args.create.name,
        emails: [],
        emailScores: {},
        phones: [],
        socials: {},
        website: args.create.website,
        scrapeStatus: "PENDING",
      })
    );
    (prisma.lead.upsert as any).mockResolvedValue({ emailUnlocked: false });
    (prisma.lead.findMany as any).mockResolvedValue([]);
    (prisma.lead.createMany as any).mockResolvedValue({ count: 0 });

    (redis.incr as any).mockResolvedValue(1);
    (redis.pexpire as any).mockResolvedValue(1);
    (redis.pttl as any).mockResolvedValue(60_000);
  });

  it("falls back from explore page cost to default page cost when credits are low", async () => {
    const places = makePlaces(80);
    (redis.get as any).mockImplementation(async (key: string) => {
      if (key === "search:list:data:global:istanbul:kebab") return JSON.stringify({ places, pageSize: 60 });
      return null;
    });

    const res = await searchPlacesInternal("Istanbul", "Kebab", undefined, "deep:0", "u1", true, undefined, "explore");

    expect(googlePlacesGateway.searchText).toHaveBeenCalledTimes(0);
    expect(res.effectiveSource).toBe("default");
    expect(res.chargedCredits).toBe(1);
    expect(res.places.length).toBe(60);

    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { credits: { decrement: 1 } },
      })
    );

    const tx = (prisma.creditTransaction.create as any).mock.calls[0][0].data;
    expect(tx.metadata.requestedSource).toBe("explore");
    expect(tx.metadata.effectiveSource).toBe("default");
    expect(tx.metadata.chargedCredits).toBe(1);
  });

  it("keeps source fallback behavior when useMapScraper flag is enabled", async () => {
    const places = makePlaces(80);
    (redis.get as any).mockImplementation(async (key: string) => {
      if (key === "search:list:data:global:istanbul:kebab") return JSON.stringify({ places, pageSize: 60 });
      return null;
    });

    const res = await searchPlacesInternal(
      "Istanbul",
      "Kebab",
      undefined,
      "deep:0",
      "u1",
      true,
      undefined,
      "explore",
      { useMapScraper: true }
    );

    expect(res.effectiveSource).toBe("default");
    expect(res.chargedCredits).toBe(1);
    expect((scraperGateway.scanRegion as any).mock.calls.length).toBe(0);
  });
});
