import { describe, it, expect, jest, beforeEach } from "@jest/globals";

jest.mock("@/lib/redis", () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: jest.fn(async () => ({ allowed: true, retryAfter: 0 })),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: jest.fn(async () => ({ ip: null, userAgent: null, requestId: "req_test", route: "/api/v1/search" })),
}));

jest.mock("@/app/actions/search-places", () => ({
  searchPlacesInternal: jest.fn(async () => ({ places: [{ place_id: "p1", name: "Place 1" }], nextPageToken: null })),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => {}),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    apiKey: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    creditTransaction: {
      create: jest.fn(),
    },
    searchCache: {
      findUnique: jest.fn(),
    },
  };
  (prisma as any).$executeRaw = jest.fn(async () => 1);
  (prisma as any).$transaction = jest.fn(async (cb: any) =>
    cb({
      ...prisma,
      $executeRaw: jest.fn(async () => 1),
    })
  );
  return {
    prisma,
    getPrismaForRole: jest.fn(() => prisma),
  };
});

import { redis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";
import { searchPlacesInternal } from "@/app/actions/search-places";
import { POST } from "../route";

describe("POST /api/v1/search metering", () => {
  function buildReq() {
    return new Request("http://localhost/api/v1/search", {
      method: "POST",
      headers: {
        authorization: "Bearer test-api-key",
        "content-type": "application/json",
      },
      body: JSON.stringify({ city: "Istanbul", keyword: "Kebab", deepSearch: false }),
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_V1_CACHE_HIT_COST_CREDITS = "1";
    process.env.API_V1_CACHE_HIT_GRACE_SECONDS = "15";
    process.env.API_V1_REQUIRE_IDEMPOTENCY = "false";
    process.env.API_V1_KEY_SCOPE_ENFORCED = "false";
    (prisma.user.findFirst as any).mockResolvedValue({
      id: "u1",
      subscriptionTier: "BUSINESS",
      credits: 10,
    });
    (prisma.apiKey.findUnique as any).mockResolvedValue(null);
    (prisma.apiKey.update as any).mockResolvedValue(null);
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.creditTransaction.create as any).mockResolvedValue(null);
    (prisma.searchCache.findUnique as any).mockResolvedValue(null);
    (redis.set as any).mockResolvedValue("OK");
    (redis.get as any).mockImplementation(async () => null);
  });

  it("charges credits on cache hit before calling searchPlacesInternal", async () => {
    (redis.get as any).mockImplementation(async (key: string) => {
      if (key.startsWith("search:global:")) {
        return JSON.stringify({ places: [{ place_id: "p1" }], nextPageToken: null });
      }
      return null;
    });

    const req = buildReq();
    const res = await POST(req as any);
    expect(res.status).toBe(200);

    expect(prisma.user.updateMany).toHaveBeenCalled();
    expect(prisma.creditTransaction.create).toHaveBeenCalled();
    expect(searchPlacesInternal).toHaveBeenCalled();
  });

  it("does not charge credits when cache miss (billing happens inside searchPlacesInternal)", async () => {
    (redis.get as any).mockImplementation(async () => null);
    (prisma.searchCache.findUnique as any).mockResolvedValue(null);

    const req = buildReq();
    const res = await POST(req as any);
    expect(res.status).toBe(200);

    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
    expect(searchPlacesInternal).toHaveBeenCalled();
  });

  it("returns 402 when cache hit cost cannot be paid", async () => {
    (prisma.user.findFirst as any).mockResolvedValue({
      id: "u1",
      subscriptionTier: "BUSINESS",
      credits: 0,
    });
    (redis.get as any).mockImplementation(async (key: string) => {
      if (key.startsWith("search:global:")) {
        return JSON.stringify({ places: [{ place_id: "p1" }], nextPageToken: null });
      }
      return null;
    });

    const req = buildReq();
    const res = await POST(req as any);
    expect(res.status).toBe(402);
    expect(searchPlacesInternal).not.toHaveBeenCalled();
  });

  it("charges only once when identical cache-hit requests repeat within grace window", async () => {
    (redis.get as any).mockImplementation(async (key: string) => {
      if (key.startsWith("search:global:")) {
        return JSON.stringify({ places: [{ place_id: "p1" }], nextPageToken: null });
      }
      return null;
    });
    (redis.set as any).mockResolvedValueOnce("OK").mockResolvedValueOnce(null);

    const first = await POST(buildReq() as any);
    const second = await POST(buildReq() as any);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(prisma.creditTransaction.create).toHaveBeenCalledTimes(1);
    expect(searchPlacesInternal).toHaveBeenCalledTimes(2);
  });
});
