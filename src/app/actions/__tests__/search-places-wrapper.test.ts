import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/queue/search-queue", () => ({
  addSearchJob: jest.fn(),
}));

jest.mock("@/lib/queue/worker-health", () => ({
  assertWorkerOnline: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/prisma", () => {
  const mockPrisma = {
    place: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    lead: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      createMany: jest.fn(),
    },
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
    searchReport: {
      upsert: jest.fn(),
    },
    searchCache: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };

  (mockPrisma as any).$executeRaw = jest.fn(async () => undefined);
  (mockPrisma as any).$transaction = jest.fn((callback: any) => callback(mockPrisma));

  return { prisma: mockPrisma };
});

jest.mock("@/lib/redis", () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    publish: jest.fn(),
  },
}));

jest.mock("@/lib/traffic-control", () => ({
  acquireLock: jest.fn(() => Promise.resolve("mock-token")),
  releaseLock: jest.fn(),
  waitForValue: jest.fn(),
}));

jest.mock("@/lib/gateway/google-places", () => ({
  googlePlacesGateway: {
    searchText: jest.fn(),
    scanCity: jest.fn(),
  },
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { googlePlacesGateway } from "@/lib/gateway/google-places";
import { addSearchJob } from "@/lib/queue/search-queue";
import { searchPlaces } from "../search-places";

describe("searchPlaces wrapper behavior", () => {
  const prevEnv = process.env.BACKGROUND_WORKER_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();

    (auth as any).mockResolvedValue({ user: { id: "test-user-id" } } as any);

    (prisma.user.findUnique as any).mockResolvedValue({
      id: "test-user-id",
      credits: 100,
      subscriptionTier: "PRO",
    });
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.searchCache.findUnique as any).mockResolvedValue(null);
    (prisma.searchCache.upsert as any).mockResolvedValue(null);
    (prisma.searchHistory.create as any).mockResolvedValue({
      id: "history-1",
      city: "Istanbul",
      keyword: "Kebab",
    });
    (prisma.searchReport.upsert as any).mockResolvedValue({ id: "report-1" });

    (prisma.place.upsert as any).mockImplementation((args: any) =>
      Promise.resolve({
        id: "db-place-id",
        googleId: args.create.googleId,
        name: args.create.name,
        emails: [],
        phones: [],
        socials: {},
        website: args.create.website,
        scrapeStatus: "PENDING",
      })
    );
    (prisma.lead.upsert as any).mockResolvedValue({ emailUnlocked: false });
    (prisma.lead.createMany as any).mockResolvedValue({ count: 0 });
    (prisma.place.findMany as any).mockResolvedValue([]);
    (prisma.lead.findMany as any).mockResolvedValue([]);

    (redis.get as any).mockResolvedValue(null);

    (googlePlacesGateway.searchText as any).mockResolvedValue({
      places: [
        {
          place_id: "place-1",
          name: "Place 1",
          formatted_address: "Addr",
          formatted_phone_number: "+90",
          rating: 4.5,
          user_ratings_total: 10,
          location: { latitude: 41.0, longitude: 29.0 },
          types: ["establishment"],
        },
      ],
      nextPageToken: undefined,
    });
  });

  afterEach(() => {
    process.env.BACKGROUND_WORKER_ENABLED = prevEnv;
  });

  it("should return immediate results (no jobId) when background worker is disabled", async () => {
    delete (process.env as any).BACKGROUND_WORKER_ENABLED;

    const res = await searchPlaces("Istanbul", "Kebab", undefined, false);

    expect(res.success).toBe(true);
    expect(res.jobId).toBeUndefined();
    expect(res.data).toHaveLength(1);
    expect((prisma.searchHistory.create as any).mock.calls.length).toBe(1);
    expect((prisma.searchReport.upsert as any).mock.calls.length).toBe(1);
    expect(res.historyId).toBe("history-1");
    expect(res.reportId).toBe("report-1");
  });

  it("should return cached results (no jobId) even when background worker is enabled", async () => {
    process.env.BACKGROUND_WORKER_ENABLED = "true";

    // Cache hit for the query key.
    (redis.get as any).mockResolvedValue(
      JSON.stringify({ places: [{ place_id: "place-1", name: "Place 1" }], nextPageToken: null })
    );

    const res = await searchPlaces("Istanbul", "Kebab", undefined, true);

    expect(res.success).toBe(true);
    expect(res.jobId).toBeUndefined();
    expect(res.data).toHaveLength(1);
    expect(addSearchJob).not.toHaveBeenCalled();
  });

  it("should reject background cached search when the user has no search credits left", async () => {
    process.env.BACKGROUND_WORKER_ENABLED = "true";
    (prisma.user.findUnique as any).mockResolvedValue({
      id: "test-user-id",
      credits: 0,
      subscriptionTier: "PRO",
    });
    (redis.get as any).mockResolvedValue(
      JSON.stringify({ places: [{ place_id: "place-1", name: "Place 1" }], nextPageToken: null })
    );

    await expect(searchPlaces("Istanbul", "Kebab", undefined, true)).rejects.toMatchObject({
      statusCode: 402,
      code: "INSUFFICIENT_CREDITS",
    });
    expect(addSearchJob).not.toHaveBeenCalled();
  });

  it("should charge the cache-hit fee on an inline (non-worker) cache hit", async () => {
    delete (process.env as any).BACKGROUND_WORKER_ENABLED;
    (redis.get as any).mockResolvedValue(
      JSON.stringify({ places: [{ place_id: "place-1", name: "Place 1" }], nextPageToken: null, chargedCredits: 50 })
    );
    // First hit inside the metering grace window -> charge.
    (redis.set as any).mockResolvedValue("OK");

    const res = await searchPlaces("Istanbul", "Kebab", undefined, false);

    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
    expect(googlePlacesGateway.searchText).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "test-user-id", credits: expect.objectContaining({ gte: expect.any(Number) }) }),
        data: { credits: { decrement: expect.any(Number) } },
      })
    );
    expect(prisma.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: "test-user-id", type: "CACHE_HIT" }) })
    );
    const decrement = (prisma.user.updateMany as any).mock.calls[0][0].data.credits.decrement;
    expect(decrement).toBeGreaterThan(0);
    expect(res.chargedCredits).toBe(decrement);
  });

  it("should not charge a repeated cache hit inside the metering grace window", async () => {
    delete (process.env as any).BACKGROUND_WORKER_ENABLED;
    (redis.get as any).mockResolvedValue(
      JSON.stringify({ places: [{ place_id: "place-1", name: "Place 1" }], nextPageToken: null, chargedCredits: 50 })
    );
    // NX set fails -> already charged moments ago.
    (redis.set as any).mockResolvedValue(null);

    const res = await searchPlaces("Istanbul", "Kebab", undefined, false);

    expect(res.success).toBe(true);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
    expect(res.chargedCredits).toBe(0);
  });

  it("should not create history/report on pagination requests", async () => {
    delete (process.env as any).BACKGROUND_WORKER_ENABLED;

    const res = await searchPlaces("Istanbul", "Kebab", "google-page-token", false);

    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
    expect((prisma.searchHistory.create as any).mock.calls.length).toBe(0);
    expect((prisma.searchReport.upsert as any).mock.calls.length).toBe(0);
    expect(res.historyId).toBeUndefined();
    expect(res.reportId).toBeUndefined();
  });

  it("should keep search successful when SearchReport table is missing", async () => {
    delete (process.env as any).BACKGROUND_WORKER_ENABLED;
    (prisma.searchReport.upsert as any).mockRejectedValue({
      code: "P2021",
      message: "The table `public.SearchReport` does not exist in the current database.",
    });

    const res = await searchPlaces("Istanbul", "Kebab", undefined, false);

    expect(res.success).toBe(true);
    expect(res.data).toHaveLength(1);
    expect(res.historyId).toBe("history-1");
    expect(res.reportId).toBeUndefined();
    expect((prisma.searchReport.upsert as any).mock.calls.length).toBe(1);
  });

  it("should enqueue a job (jobId set) when background worker is enabled and cache is missing", async () => {
    process.env.BACKGROUND_WORKER_ENABLED = "true";
    (redis.get as any).mockResolvedValue(null);
    (addSearchJob as any).mockResolvedValue("mock-job-id");

    const res = await searchPlaces("Istanbul", "Kebab", undefined, true);

    expect(res.success).toBe(true);
    expect(res.jobId).toBe("mock-job-id");
    expect(res.data).toEqual([]);
  });

  it("should forward geo context to Google for long international locations", async () => {
    delete (process.env as any).BACKGROUND_WORKER_ENABLED;

    const city = "Hotan, Hotan Prefecture, Xinjiang Uygur Autonomous Region, China";
    const res = await searchPlaces(city, "restaurant", undefined, false, "default", {
      geoContext: {
        countryCode: "CN",
        stateCode: "XJ",
        cityName: "Hotan",
      },
    });

    expect(res.success).toBe(true);
    expect(googlePlacesGateway.searchText).toHaveBeenCalledWith(
      `restaurant in ${city}`,
      expect.objectContaining({
        regionCode: "CN",
        languageCode: "en",
      })
    );
  });
});
