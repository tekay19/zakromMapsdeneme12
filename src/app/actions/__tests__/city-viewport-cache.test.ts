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
    eval: jest.fn(),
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

import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { googlePlacesGateway } from "@/lib/gateway/google-places";
import { searchPlacesInternal } from "../search-places";

function makePlaces(prefix: string, n: number) {
  return Array.from({ length: n }).map((_, i) => ({
    place_id: `${prefix}-${i + 1}`,
    name: `Place ${i + 1}`,
    formatted_address: `Addr ${i + 1}`,
    rating: 4.3,
    user_ratings_total: 100,
    location: { latitude: 41.0, longitude: 29.0 },
    types: ["establishment"],
  }));
}

describe("City viewport cache", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DEEP_SEARCH_PAGE_SIZE = "10";
    process.env.CITY_VIEWPORT_CACHE_TTL_SECONDS = "2592000";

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

    const store = new Map<string, string>();
    (redis.get as any).mockImplementation(async (key: string) => store.get(key) ?? null);
    (redis.set as any).mockImplementation(async (key: string, value: string) => {
      store.set(key, value);
      return "OK";
    });
    (redis.incr as any).mockResolvedValue(1);
    (redis.pexpire as any).mockResolvedValue(1);
    (redis.pttl as any).mockResolvedValue(60_000);

    (googlePlacesGateway.searchText as any).mockImplementation(async (query: string, options: any) => {
      if (query === "Istanbul" && options?.pageSize === 5) {
        return {
          places: [
            {
              place_id: "city-1",
              name: "Istanbul",
              types: ["locality"],
              viewport: {
                northeast: { latitude: 41.3, longitude: 29.4 },
                southwest: { latitude: 40.8, longitude: 28.7 },
              },
            },
          ],
        };
      }

      return {
        places: makePlaces(query.replace(/\s+/g, "-").toLowerCase(), 10),
        nextPageToken: undefined,
      };
    });
  });

  it("probes city viewport once and reuses it for subsequent keywords in the same city", async () => {
    await searchPlacesInternal("Istanbul", "Kebab", undefined, undefined, "u1", true);
    await searchPlacesInternal("Istanbul", "Pizza", undefined, undefined, "u1", true);

    const cityProbeCalls = (googlePlacesGateway.searchText as any).mock.calls.filter(
      ([query, options]: [string, any]) => query === "Istanbul" && options?.pageSize === 5
    );
    expect(cityProbeCalls.length).toBe(1);
  });
});
