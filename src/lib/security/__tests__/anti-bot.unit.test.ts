import {
  clearAntiBotCacheForTests,
  getClientIpFromHeaders,
  inspectRequestForAntiBot,
  isPrivateOrLoopbackIp,
  normalizeIp,
  shouldInspectPath,
} from "@/lib/security/anti-bot";

describe("anti-bot helpers", () => {
  beforeEach(() => {
    clearAntiBotCacheForTests();
  });

  it("normalizes forwarded IPv4 values", () => {
    expect(normalizeIp("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(normalizeIp("198.51.100.7, 10.0.0.5")).toBe("198.51.100.7");
  });

  it("detects private and loopback addresses", () => {
    expect(isPrivateOrLoopbackIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrLoopbackIp("10.0.0.5")).toBe(true);
    expect(isPrivateOrLoopbackIp("203.0.113.9")).toBe(false);
  });

  it("skips excluded API routes but protects public pages", () => {
    expect(shouldInspectPath("/auth/signin", { SECURITY_ANTIBOT_ENABLED: "true" })).toBe(true);
    expect(shouldInspectPath("/pricing", { SECURITY_ANTIBOT_ENABLED: "true" })).toBe(true);
    expect(shouldInspectPath("/api/auth/login", { SECURITY_ANTIBOT_ENABLED: "true" })).toBe(true);
    expect(shouldInspectPath("/api/v1/search", { SECURITY_ANTIBOT_ENABLED: "true" })).toBe(false);
    expect(shouldInspectPath("/api/webhooks/stripe", { SECURITY_ANTIBOT_ENABLED: "true" })).toBe(false);
  });

  it("uses x-real-ip by default and ignores spoofable proxy headers", () => {
    const ip = getClientIpFromHeaders(
      new Headers({
        "x-real-ip": "198.51.100.20",
        "x-forwarded-for": "203.0.113.50",
        "cf-connecting-ip": "203.0.113.60",
      }),
      { SECURITY_ANTIBOT_ENABLED: "true" }
    );

    expect(ip).toBe("198.51.100.20");
  });

  it("only trusts x-forwarded-for when explicitly enabled", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.70, 10.0.0.2",
    });

    expect(getClientIpFromHeaders(headers, { SECURITY_ANTIBOT_ENABLED: "true" })).toBeNull();
    expect(
      getClientIpFromHeaders(headers, {
        SECURITY_ANTIBOT_ENABLED: "true",
        SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR: "true",
      })
    ).toBe("203.0.113.70");
  });

  it("blocks anonymous networks when provider flags the IP as proxy", async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        status: "ok",
        ip: "203.0.113.9",
        "203.0.113.9": {
          proxy: "yes",
          type: "VPN",
          risk: "97",
          provider: "Test VPN",
        },
      }),
    })) as unknown as typeof fetch;

    const decision = await inspectRequestForAntiBot(
      {
        headers: new Headers({
          "x-real-ip": "203.0.113.9",
        }),
        nextUrl: { pathname: "/auth/signin" },
      },
      {
        env: { SECURITY_ANTIBOT_ENABLED: "true" },
        fetchImpl: fetchMock,
        now: 1_000,
      }
    );

    expect(decision).toMatchObject({
      action: "block",
      ip: "203.0.113.9",
      verdict: {
        proxy: true,
        type: "VPN",
        risk: 97,
      },
    });
  });

  it("fails open when provider is unavailable", async () => {
    const fetchMock = jest.fn(async () => ({
      ok: false,
      json: async () => ({}),
    })) as unknown as typeof fetch;

    const decision = await inspectRequestForAntiBot(
      {
        headers: new Headers({
          "x-real-ip": "203.0.113.10",
        }),
        nextUrl: { pathname: "/auth/signin" },
      },
      {
        env: { SECURITY_ANTIBOT_ENABLED: "true" },
        fetchImpl: fetchMock,
        now: 2_000,
      }
    );

    expect(decision).toEqual({
      action: "allow",
      reason: "provider-unavailable",
      ip: "203.0.113.10",
    });
  });

  it("caches provider results per IP", async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        status: "ok",
        ip: "203.0.113.9",
        "203.0.113.9": {
          proxy: "yes",
          type: "VPN",
          risk: "97",
        },
      }),
    })) as unknown as typeof fetch;

    await inspectRequestForAntiBot(
      {
        headers: new Headers({ "x-real-ip": "203.0.113.9" }),
        nextUrl: { pathname: "/auth/signin" },
      },
      {
        env: { SECURITY_ANTIBOT_ENABLED: "true" },
        fetchImpl: fetchMock,
        now: 3_000,
      }
    );

    await inspectRequestForAntiBot(
      {
        headers: new Headers({ "x-real-ip": "203.0.113.9" }),
        nextUrl: { pathname: "/auth/signin" },
      },
      {
        env: { SECURITY_ANTIBOT_ENABLED: "true" },
        fetchImpl: fetchMock,
        now: 4_000,
      }
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
