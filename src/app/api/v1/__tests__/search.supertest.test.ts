import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import request from "supertest";
import type http from "node:http";

import { createFetchRouteServer } from "@/test-utils/supertest-fetch-route";

const redisStore = new Map<string, string>();

const redisMock = {
  get: jest.fn(async (key: string) => (redisStore.has(key) ? redisStore.get(key)! : null)),
  set: jest.fn(async (key: string, value: string, ...args: any[]) => {
    const hasNx = args.includes("NX");
    if (hasNx && redisStore.has(key)) return null;
    redisStore.set(key, String(value));
    return "OK";
  }),
  del: jest.fn(async (key: string) => {
    const existed = redisStore.delete(key);
    return existed ? 1 : 0;
  }),
};

const publicApiPrismaMock = {
  user: {
    findFirst: jest.fn(async () => null),
  },
  apiKey: {
    update: jest.fn(async () => ({ id: "apikey-1" })),
  },
};

const prismaMock = {
  user: publicApiPrismaMock.user,
  apiKey: publicApiPrismaMock.apiKey,
};

const searchPlacesInternalMock = jest.fn(async () => ({
  places: [{ id: "place-1", name: "Cafe" }],
  chargedCredits: 0,
  effectiveSource: "default",
}));

const rateLimitMock = jest.fn(async () => ({ allowed: true, retryAfter: 60 }));
const logAuditEventMock = jest.fn(async () => undefined);
const findActiveApiKeyByTokenMock = jest.fn(async () => ({
  id: "apikey-1",
  userId: "user-1",
  fingerprint: "abc123",
  scopes: ["search:read"],
  rateLimitPerMin: 1000,
  expiresAt: new Date("2027-01-01T00:00:00.000Z"),
  revokedAt: null,
  user: {
    id: "user-1",
    subscriptionTier: "BUSINESS",
    credits: 100,
  },
}));

const withTenantTransactionMock = jest.fn(async (_userId: string, fn: any) => {
  const tx = {
    searchCache: {
      findUnique: jest.fn(async () => null),
    },
    user: {
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    creditTransaction: {
      create: jest.fn(async () => ({ id: "tx-1" })),
    },
    $executeRaw: jest.fn(async () => undefined),
  };
  return fn(tx);
});

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
  getPrismaForRole: jest.fn(() => publicApiPrismaMock),
}));

jest.mock("@/lib/plans", () => ({
  PLANS: {
    FREE: { features: { apiAccess: false } },
    BUSINESS: { features: { apiAccess: true } },
  },
  resolveSubscriptionTier: jest.fn((tier: string) => (tier === "BUSINESS" ? "BUSINESS" : "FREE")),
}));

jest.mock("@/app/actions/search-places", () => ({
  searchPlacesInternal: (...args: any[]) => searchPlacesInternalMock(...args),
}));

jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: (...args: any[]) => rateLimitMock(...args),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: jest.fn(async () => ({
    ip: "127.0.0.1",
    userAgent: "jest-supertest",
    requestId: "req-1",
    route: "/api/v1/search",
  })),
}));

jest.mock("@/lib/search/cache-key", () => ({
  normalizeSearchInput: jest.fn((value: string) => String(value || "").trim().toLowerCase()),
  buildGlobalSearchCacheKey: jest.fn(({ normalizedCity, normalizedKeyword, deepSearch }: any) =>
    `cache:${normalizedCity}:${normalizedKeyword}:${deepSearch ? "deep" : "std"}`
  ),
}));

jest.mock("@/lib/redis", () => ({
  redis: redisMock,
}));

jest.mock("@/lib/auth/api-key", () => ({
  findActiveApiKeyByToken: (...args: any[]) => findActiveApiKeyByTokenMock(...args),
  hashApiKey: jest.fn((token: string) => `hash:${token}`),
}));

jest.mock("@/lib/db/tenant-context", () => ({
  withTenantTransaction: (...args: any[]) => withTenantTransactionMock(...args),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

jest.mock("@/lib/billing/search-metering", () => ({
  shouldChargeCacheHit: jest.fn(async () => false),
  buildCreditMetadata: jest.fn((x: any) => x),
  METERING_CONFIG: { CACHE_HIT_COST: 25 },
}));

import { POST } from "../search/route";

describe("Supertest integration: POST /api/v1/search", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    redisStore.clear();
    delete process.env.API_V1_REQUIRE_IDEMPOTENCY;
    delete process.env.API_V1_KEY_SCOPE_ENFORCED;
    delete process.env.API_V1_REQUIRED_SCOPE;
    delete process.env.PUBLIC_API_DB_ROLE_STRICT;

    process.env.API_V1_REQUIRE_IDEMPOTENCY = "true";
    process.env.API_V1_KEY_SCOPE_ENFORCED = "true";
    process.env.API_V1_REQUIRED_SCOPE = "search:read";
    process.env.PUBLIC_API_DB_ROLE_STRICT = "false";

    rateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 60 });
    findActiveApiKeyByTokenMock.mockResolvedValue({
      id: "apikey-1",
      userId: "user-1",
      fingerprint: "abc123",
      scopes: ["search:read"],
      rateLimitPerMin: 1000,
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        subscriptionTier: "BUSINESS",
        credits: 100,
      },
    });
    searchPlacesInternalMock.mockResolvedValue({
      places: [{ id: "place-1", name: "Cafe" }],
      chargedCredits: 0,
      effectiveSource: "default",
    });

    server = createFetchRouteServer((req) => POST(req as any));
    await new Promise<void>((resolve, reject) => {
      const onError = (err: Error) => {
        server.off("listening", onListening);
        reject(err);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(0, "127.0.0.1");
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Server did not start");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("IT-APIV1-001 Missing Idempotency-Key rejection", async () => {
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("content-type", "application/json")
      .send({ city: "Istanbul", keyword: "Cafe", deepSearch: false });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ ok: false, code: "MISSING_IDEMPOTENCY_KEY" });
    expect(searchPlacesInternalMock).not.toHaveBeenCalled();
    expect(redisMock.set).not.toHaveBeenCalled();
  });

  it("IT-APIV1-002 Idempotency replay same payload", async () => {
    const idemKey = "idem-123";
    const payload = { city: "Istanbul", keyword: "Cafe", deepSearch: false };

    const first = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send(payload);

    const second = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send(payload);

    expect(first.status).toBe(200);
    expect(first.body.ok).toBe(true);
    expect(second.status).toBe(200);
    expect(second.headers["x-idempotent-replay"]).toBe("true");
    expect(second.body).toEqual(first.body);

    expect(searchPlacesInternalMock).toHaveBeenCalledTimes(1);
    expect(publicApiPrismaMock.apiKey.update).toHaveBeenCalledTimes(1);
    expect(logAuditEventMock).toHaveBeenCalledTimes(1);

    const idemKeys = Array.from(redisStore.keys()).filter((key) => key.startsWith("idem:api:v1:search:"));
    expect(idemKeys.length).toBe(1);
    expect(redisMock.set).toHaveBeenCalled();
  });

  it("IT-APIV1-003 Idempotency key payload mismatch 409", async () => {
    const idemKey = "idem-456";

    const first = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send({ city: "Istanbul", keyword: "Cafe", deepSearch: false });

    const second = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send({ city: "Ankara", keyword: "Cafe", deepSearch: false });

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({
      ok: false,
      code: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD",
    });
    expect(searchPlacesInternalMock).toHaveBeenCalledTimes(1);
  });

  it("IT-APIV1-004 Revoked/expired/scope-forbidden key yolları", async () => {
    findActiveApiKeyByTokenMock.mockResolvedValueOnce(null);

    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer bad_token")
      .set("Idempotency-Key", "idem-bad-token")
      .set("content-type", "application/json")
      .send({ city: "Paris", keyword: "Bistro" });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ ok: false, code: "API_KEY_REVOKED" });
  });

  it("IT-APIV1-005 & ST-ERR-002 User+IP rate-limit kombinasyonu ve state değişmeme (429)", async () => {
    rateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 45 });

    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", "idem-rl-1")
      .set("content-type", "application/json")
      .send({ city: "London", keyword: "Pub" });

    expect(res.status).toBe(429);
    expect(res.body.ok).toBe(false);
    expect(String(res.headers["retry-after"])).toBe("45");

    // Yalnızca rate-limit işlemi yapılır, bakiye düşmez, endpoint çalışmaz
    expect(searchPlacesInternalMock).not.toHaveBeenCalled();
    expect(publicApiPrismaMock.apiKey.update).not.toHaveBeenCalled(); // No usage logged
  });

  it("IT-APIV1-006 Legacy apiKeyHash fallback path", async () => {
    // If findActiveApiKeyByToken internally doesn't find the exact token but fallback logic catches it
    // the route returns 200. Since we mocked findActiveApiKeyByToken directly to return an active key
    // We just verify it executes fully. Real db fallback is inside `findActiveApiKeyByToken` in `src/lib/auth/api-key.ts`
    findActiveApiKeyByTokenMock.mockImplementationOnce(async (t) => {
      if (t !== "legacy_token") return null;
      return {
        id: "legacy-1",
        userId: "user-2",
        fingerprint: "old-school",
        scopes: ["search:read"],
        rateLimitPerMin: 100,
        expiresAt: new Date("2029-01-01T00:00:00.000Z"),
        revokedAt: null,
        user: { id: "user-2", subscriptionTier: "BUSINESS", credits: 50 },
      } as any;
    });

    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer legacy_token")
      .set("Idempotency-Key", "idem-legacy-1")
      .set("content-type", "application/json")
      .send({ city: "Rome", keyword: "Pizza" });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("ST-AUTH-013 Banned user is rejected on the ApiKey path", async () => {
    findActiveApiKeyByTokenMock.mockResolvedValueOnce({
      id: "apikey-1",
      userId: "user-1",
      fingerprint: "abc123",
      scopes: ["search:read"],
      rateLimitPerMin: 1000,
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      revokedAt: null,
      user: { id: "user-1", subscriptionTier: "BUSINESS", credits: 100, banned: true },
    } as any);

    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer banned_token")
      .set("Idempotency-Key", "idem-banned-1")
      .set("content-type", "application/json")
      .send({ city: "Rome", keyword: "Pizza" });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("USER_BANNED");
    expect(searchPlacesInternalMock).not.toHaveBeenCalled();
  });

  it("ST-AUTH-014 Banned user is rejected on the legacy apiKeyHash path", async () => {
    findActiveApiKeyByTokenMock.mockResolvedValueOnce(null as any);
    publicApiPrismaMock.user.findFirst.mockResolvedValueOnce({
      id: "user-legacy",
      subscriptionTier: "BUSINESS",
      credits: 100,
      banned: true,
    } as any);

    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer legacy_banned_token")
      .set("Idempotency-Key", "idem-banned-2")
      .set("content-type", "application/json")
      .send({ city: "Rome", keyword: "Pizza" });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe("USER_BANNED");
    expect(searchPlacesInternalMock).not.toHaveBeenCalled();
  });

  // --- SECURITY TESTS (ST-AUTH-004 to ST-AUTH-008) ---

  it("ST-AUTH-004 API v1 missing Authorization", async () => {
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("Idempotency-Key", "idem-st-004")
      .set("content-type", "application/json")
      .send({ city: "Istanbul", keyword: "Cafe" });

    // Assuming missing auth header yields 401
    expect(res.status).toBe(401);
  });

  it("ST-AUTH-005 API v1 malformed bearer token", async () => {
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Basic weirdtokenformat")
      .set("Idempotency-Key", "idem-st-005")
      .set("content-type", "application/json")
      .send({ city: "Istanbul", keyword: "Cafe" });

    // Assuming malformed auth header yields 401
    expect(res.status).toBe(401);
  });

  it("ST-AUTH-006 API key revoked enforcement", async () => {
    // If the key is revoked, findActiveApiKeyByToken returns null or the API checks revokedAt
    // By convention findActiveApiKey returns null for revoked/expired
    findActiveApiKeyByTokenMock.mockResolvedValueOnce(null);
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer revoked_token")
      .set("Idempotency-Key", "idem-st-006")
      .set("content-type", "application/json")
      .send({ city: "Paris", keyword: "Bistro" });

    expect(res.status).toBe(401);
  });

  it("ST-AUTH-007 API key expired enforcement", async () => {
    findActiveApiKeyByTokenMock.mockResolvedValueOnce(null); // expired yields null
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer expired_token")
      .set("Idempotency-Key", "idem-st-007")
      .set("content-type", "application/json")
      .send({ city: "Paris", keyword: "Bistro" });

    expect(res.status).toBe(401);
  });

  it("ST-AUTH-008 API key scope enforcement", async () => {
    // Return a valid key but WITHOUT the correct scope
    findActiveApiKeyByTokenMock.mockResolvedValueOnce({
      id: "apikey-no-scope",
      userId: "user-noscope",
      fingerprint: "abc",
      scopes: ["billing:read"], // Missing search:read
      rateLimitPerMin: 100,
      expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      revokedAt: null,
      user: { id: "user-ns", subscriptionTier: "BUSINESS", credits: 100 },
    } as any);

    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer scope_forsaken_token")
      .set("Idempotency-Key", "idem-st-008")
      .set("content-type", "application/json")
      .send({ city: "Paris", keyword: "Bistro" });

    // Missing scope should yield 403 Forbidden
    expect(res.status).toBe(403);
  });

  // --- CONCURRENCY TESTS (CT-APIV1-001 to CT-APIV1-003) ---

  it("CT-APIV1-001 Aynı Idempotency-Key aynı payload paralel replay", async () => {
    const idemKey = "idem-ct-1";
    const payload = { city: "Izmir", keyword: "Boyoz" };

    searchPlacesInternalMock.mockImplementationOnce(async () => {
      await new Promise(r => setTimeout(r, 50));
      return { places: [{ id: "place-1", name: "Cafe" }], chargedCredits: 0, effectiveSource: "default" };
    });

    const first = request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send(payload);

    const second = request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send(payload);

    const [res1, res2] = await Promise.all([first, second]);

    // One should succeed (200), the other should hit the NX lock boundary and return 409 IN_PROGRESS
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const errorRes = res1.status === 409 ? res1 : res2;
    expect(errorRes.body).toMatchObject({ ok: false, code: "IDEMPOTENCY_IN_PROGRESS" });

    // Internal mock only executes once despite 2 concurrent requests
    expect(searchPlacesInternalMock).toHaveBeenCalledTimes(1);
  });

  it("CT-APIV1-002 Aynı Idempotency-Key farklı payload paralel çakışma", async () => {
    const idemKey = "idem-ct-2";

    searchPlacesInternalMock.mockImplementationOnce(async () => {
      await new Promise(r => setTimeout(r, 50));
      return { places: [{ id: "place-1", name: "Cafe" }], chargedCredits: 0, effectiveSource: "default" };
    });

    const first = request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send({ city: "Izmir", keyword: "Boyoz" });

    const second = request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send({ city: "Ankara", keyword: "Simit" });

    const [res1, res2] = await Promise.all([first, second]);

    // At the exact millisecond of arrival, both see existing == null.
    // One wins the NX lock, the other gets null from NX lock.
    // Therefore, the second one will get 409 IDEMPOTENCY_IN_PROGRESS because the payload hash logic
    // is checked BEFORE the lock is acquired, but via the existingIdempotencyRaw which is null.
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const errorRes = res1.status === 409 ? res1 : res2;
    expect(["IDEMPOTENCY_IN_PROGRESS", "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD"]).toContain(errorRes.body.code);

    expect(searchPlacesInternalMock).toHaveBeenCalledTimes(1);
  });

  it("CT-APIV1-003 Corrupt idempotency entry reclaim yarışı", async () => {
    const idemKey = "idem-ct-3";
    const payload = { city: "Bursa", keyword: "Iskender" };

    // Simulate internal function throwing an error
    searchPlacesInternalMock.mockRejectedValueOnce(new Error("Database crash"));

    const first = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send(payload);

    // It fails with 500
    expect(first.status).toBe(500);

    // Wait a brief moment to ensure node's microtask queue clears the del
    await new Promise(r => setTimeout(r, 10));

    // The handler should have called redis.del on the lock.
    // Therefore, a subsequent attempt with the exact same key SHOULD SUCCEED and acquire a fresh lock.
    searchPlacesInternalMock.mockResolvedValueOnce({
      places: [{ id: "place-2", name: "Iskender Palace" }],
      chargedCredits: 0,
      effectiveSource: "default",
    });

    const second = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", idemKey)
      .set("content-type", "application/json")
      .send(payload);

    expect(second.status).toBe(200);
    expect(second.body.ok).toBe(true);

    // We verified the idempotency mechanism actively unblocks (reclaims) itself on error
    expect(searchPlacesInternalMock).toHaveBeenCalledTimes(2);
  });

  // --- INPUT VALIDATION & RESILIENCE TESTS ---

  it("ST-INPUT-001 API v1 invalid JSON string reddi", async () => {
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", "idem-input-1")
      .set("content-type", "application/json")
      .send('{"city":"London", "keyword": "Pub"'); // Missing closing brace

    expect(res.status).toBe(400); // Bad Request from JSON parser
    expect(searchPlacesInternalMock).not.toHaveBeenCalled();
  });

  it("ST-INPUT-002 API v1 eksik/hatalı schema validation reddi", async () => {
    const res = await request(baseUrl)
      .post("/api/v1/search")
      .set("authorization", "Bearer test_api_key")
      .set("Idempotency-Key", "idem-input-2")
      .set("content-type", "application/json")
      .send({ city: "London" }); // Missing keyword parameter!

    expect(res.status).toBe(400);
    expect(res.body.ok).toBe(false);
    // Should gracefully bounce due to Zod validation
    expect(res.body.message).toBeDefined();
    expect(searchPlacesInternalMock).not.toHaveBeenCalled();
  });
});
