import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

const prevEnv = { ...process.env };

jest.mock("@/lib/redis", () => ({
  redis: {
    incrbyfloat: jest.fn(),
    expire: jest.fn(),
    incr: jest.fn(),
    decr: jest.fn(),
    pttl: jest.fn(),
    set: jest.fn(),
  },
}));

jest.mock("@/lib/traffic-control", () => ({
  withCircuitBreaker: jest.fn(async (_name: any, _cfg: any, work: any) => work()),
  withInflightLimiter: jest.fn(async (_name: any, _max: any, _ttl: any, work: any) => work()),
  sleep: jest.fn(async () => undefined),
}));

describe("Google Places rate limit handling", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    process.env = {
      ...prevEnv,
      GOOGLE_PLACES_MOCK: "false",
      GOOGLE_PLACES_MIN_INTERVAL_MS: "0",
      GOOGLE_PLACES_MAX_CONCURRENCY: "1",
    };
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    jest.restoreAllMocks();
  });

  it("rotates to the next API key after a 429 response", async () => {
    process.env.GOOGLE_PLACES_API_KEYS = "key-1,key-2";

    const { redis } = await import("@/lib/redis");
    (redis as any).incrbyfloat.mockResolvedValue(0.01);
    (redis as any).expire.mockResolvedValue(1);
    (redis as any).incr.mockResolvedValue(1);
    (redis as any).decr.mockResolvedValue(1);
    (redis as any).pttl.mockResolvedValue(-2);
    (redis as any).set.mockResolvedValue("OK");

    const fetchMock = jest
      .spyOn(globalThis as any, "fetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: { get: jest.fn((name: string) => (name === "retry-after" ? "1" : null)) },
        text: jest.fn(async () => '{"error":"quota"}'),
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: jest.fn(() => null) },
        json: jest.fn(async () => ({
          places: [{ id: "place-1", displayName: { text: "Test Place" } }],
        })),
      } as any);

    const { googlePlacesGateway } = await import("@/lib/gateway/google-places");
    const result = await googlePlacesGateway.searchText("kebab");

    expect(result.places).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(((fetchMock.mock.calls[0]?.[1] as any)?.headers || {})["X-Goog-Api-Key"]).toBe("key-1");
    expect(((fetchMock.mock.calls[1]?.[1] as any)?.headers || {})["X-Goog-Api-Key"]).toBe("key-2");
    expect((redis as any).set).toHaveBeenCalledWith(
      expect.stringContaining("google:places:key-cooldown:"),
      expect.any(String),
      "PX",
      1000
    );
  });

  it("surfaces a retryable 429 error when all attempts are rate limited", async () => {
    process.env.GOOGLE_PLACES_API_KEYS = "solo-key";

    const { redis } = await import("@/lib/redis");
    (redis as any).incrbyfloat.mockResolvedValue(0.01);
    (redis as any).expire.mockResolvedValue(1);
    (redis as any).incr.mockResolvedValue(1);
    (redis as any).decr.mockResolvedValue(1);
    (redis as any).pttl.mockResolvedValue(-2);
    (redis as any).set.mockResolvedValue("OK");

    jest.spyOn(globalThis as any, "fetch").mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: jest.fn((name: string) => (name === "retry-after" ? "2" : null)) },
      text: jest.fn(async () => '{"error":"quota"}'),
    } as any);

    const { googlePlacesGateway } = await import("@/lib/gateway/google-places");

    await expect(googlePlacesGateway.searchText("kebab")).rejects.toMatchObject({
      message: "Google Places arama limiti dolu. Biraz sonra tekrar deneyin.",
      statusCode: 429,
      retryAfterSec: 2,
      code: "GOOGLE_PLACES_RATE_LIMIT",
    });
  });
});
