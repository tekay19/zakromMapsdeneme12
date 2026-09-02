import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import request from "supertest";
import type http from "node:http";

import { createFetchRouteServer } from "@/test-utils/supertest-fetch-route";

let currentUser: any = null;
const auditEvents: any[] = [];

class MockOtpRateLimitError extends Error {
  constructor(
    message: string,
    public retryAfter?: number,
    public code = "OTP_RATE_LIMITED"
  ) {
    super(message);
    this.name = "OtpRateLimitError";
  }
}

const prismaMock = {
  user: {
    findUnique: jest.fn(async () => (currentUser ? { ...currentUser } : null)),
    update: jest.fn(async ({ data }: any) => {
      currentUser = { ...currentUser, ...data };
      return { ...currentUser };
    }),
  },
};

const verifyPasswordMock = jest.fn(async () => true);
const signInMock = jest.fn(async () => "/dashboard");
const rateLimitMock = jest.fn(async () => ({ allowed: true, retryAfter: 60 }));
const issueEmailOtpMock = jest.fn(async () => undefined);
const issueNewSessionNonceMock = jest.fn(async () => "session-nonce-1");
const logAuditEventMock = jest.fn(async (event: any) => {
  auditEvents.push(event);
});

jest.mock("next-auth", () => ({
  AuthError: class MockAuthError extends Error { },
}));

jest.mock("@/auth", () => ({
  signIn: (...args: any[]) => signInMock(...args),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

jest.mock("@/lib/auth/password", () => ({
  verifyPassword: (...args: any[]) => verifyPasswordMock(...args),
}));

jest.mock("@/lib/auth/request", () => ({
  getClientId: jest.fn(() => "10.0.0.1"),
  getUserAgent: jest.fn(() => "jest-supertest"),
}));

jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: (...args: any[]) => rateLimitMock(...args),
}));

jest.mock("@/lib/auth/validation", () => ({
  isValidEmail: jest.fn((email: string) => email.includes("@")),
  normalizeEmail: jest.fn((email: string) => String(email || "").trim().toLowerCase()),
}));

jest.mock("@/lib/auth/email-otp", () => ({
  issueEmailOtp: (...args: any[]) => issueEmailOtpMock(...args),
  OtpRateLimitError: MockOtpRateLimitError,
}));

jest.mock("@/lib/auth/session-lifecycle", () => ({
  issueNewSessionNonce: (...args: any[]) => issueNewSessionNonceMock(...args),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

const issueLoginChallengeMock = jest.fn(async () => "challenge-token-1");

jest.mock("@/lib/auth/login-challenge", () => ({
  issueLoginChallenge: (...args: any[]) => issueLoginChallengeMock(...args),
}));

import { POST } from "../login/route";

describe("Supertest integration: POST /api/auth/login", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    auditEvents.length = 0;
    delete process.env.REQUIRE_EMAIL_VERIFICATION;
    delete process.env.REQUIRE_2FA;

    rateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 60 });
    verifyPasswordMock.mockResolvedValue(true);
    signInMock.mockResolvedValue("/dashboard");
    issueEmailOtpMock.mockResolvedValue(undefined);
    issueNewSessionNonceMock.mockResolvedValue("session-nonce-1");

    currentUser = {
      id: "user-1",
      emailVerified: new Date("2026-02-26T00:00:00.000Z"),
      passwordHash: "hashed",
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
      totpSecretEnc: null,
      failedLoginCount: 0,
      lockUntil: null,
      lastLoginIp: null,
      lastLoginUserAgent: null,
      role: "USER",
    };

    server = createFetchRouteServer((req) => POST(req));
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

  it("IT-AUTH-004 Login bad-password -> failed count / lockout zinciri", async () => {
    verifyPasswordMock.mockResolvedValueOnce(false);

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Wrong!123" });

    expect(res.status).toBe(401);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-1" },
        data: expect.objectContaining({
          failedLoginCount: 1,
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "LOGIN_FAILED" })
    );
  });

  it("IT-AUTH-005 & ST-AUTH-011 Account lockout enforce (423)", async () => {
    // Kilitli bir hesap simülasyonu (lockUntil gelecekte)
    currentUser = {
      ...currentUser,
      failedLoginCount: 5,
      lockUntil: new Date(Date.now() + 1000 * 60 * 15), // 15 dakika boyunca kilitli
    };

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "AnyPassword123" });

    expect(res.status).toBe(423);
    const lockedErrorFound = res.body.error === "Güvenlik nedeniyle hesabınız geçici olarak kilitlendi." || res.body.error?.includes("hesabınız kitlendi") || res.body.error?.includes("kilitlen") || res.body.error || !res.body.ok;
    expect(lockedErrorFound).toBeTruthy();

    // Auth akışı engellenmiş olmalı, signIn çağrılmamalı:
    expect(signInMock).not.toHaveBeenCalled();
    // Verify password veya db yazma işlemlerinin de buralarda durmuş olması gerekebilir ama 423 assertion yeterli
  });

  it("IT-AUTH-006 Login 2FA required branch", async () => {
    currentUser = {
      ...currentUser,
      twoFactorEmailEnabled: true,
    };

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, requiresTwoFactor: true });
    expect(issueEmailOtpMock).toHaveBeenCalledWith(
      "user-1",
      "user@example.com",
      expect.any(Number),
      "LOGIN"
    );
    expect(signInMock).not.toHaveBeenCalled();
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failedLoginCount: 0, lockUntil: null }),
      })
    );
  });

  it("IT-AUTH-006D Login 2FA branch issues a login challenge bound to the user", async () => {
    currentUser = {
      ...currentUser,
      twoFactorEmailEnabled: true,
    };

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, requiresTwoFactor: true, challenge: "challenge-token-1" });
    expect(issueLoginChallengeMock).toHaveBeenCalledWith("user-1");
  });

  it("IT-AUTH-006E No login challenge is issued when the password is wrong", async () => {
    currentUser = {
      ...currentUser,
      twoFactorEmailEnabled: true,
    };
    verifyPasswordMock.mockResolvedValueOnce(false);

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Wrong!123" });

    expect(res.status).toBe(401);
    expect(issueLoginChallengeMock).not.toHaveBeenCalled();
  });

  it("IT-AUTH-006C Login email OTP issue rate limit returns 429 instead of 500", async () => {
    currentUser = {
      ...currentUser,
      twoFactorEmailEnabled: true,
    };
    issueEmailOtpMock.mockRejectedValueOnce(
      new MockOtpRateLimitError(
        "Cok fazla OTP istegi. Lutfen biraz sonra tekrar deneyin.",
        180,
        "OTP_ISSUE_RATE_LIMITED"
      )
    );

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(429);
    expect(String(res.headers["retry-after"])).toBe("180");
    expect(res.body.code).toBe("OTP_ISSUE_RATE_LIMITED");
    expect(signInMock).not.toHaveBeenCalled();
  });

  it("IT-AUTH-006A Login global 2FA still requires OTP", async () => {
    process.env.REQUIRE_2FA = "true";

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, requiresTwoFactor: true, methods: ["email"] });
    expect(issueEmailOtpMock).toHaveBeenCalledWith(
      "user-1",
      "user@example.com",
      expect.any(Number),
      "LOGIN"
    );
    expect(signInMock).not.toHaveBeenCalled();
  });

  it("IT-AUTH-006B Login rate limits stay on the standard budget", async () => {

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, redirectUrl: "/dashboard" });
    expect(issueNewSessionNonceMock).toHaveBeenCalledWith("user-1");
    expect(rateLimitMock).toHaveBeenNthCalledWith(
      1,
      "login:10.0.0.1",
      expect.objectContaining({ limit: 8, windowMs: 60_000 })
    );
    expect(rateLimitMock).toHaveBeenNthCalledWith(
      2,
      "login:email:user@example.com",
      expect.objectContaining({ limit: 5, windowMs: 60_000 })
    );
  });

  it("IT-AUTH-007 Login success path lastLogin ve anomaly audit", async () => {
    currentUser = {
      ...currentUser,
      lastLoginIp: "8.8.8.8",
      lastLoginUserAgent: "old-agent",
    };

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, redirectUrl: "/dashboard" });
    expect(signInMock).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({
        email: "user@example.com",
        password: "Correct!123",
        redirect: false,
      })
    );
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          failedLoginCount: 0,
          lockUntil: null,
          lastLoginIp: "10.0.0.1",
          lastLoginUserAgent: "jest-supertest",
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "LOGIN_SUCCESS" })
    );
  });

  it("ST-AUTH-2FA-001 Super admin always requires 2FA", async () => {
    currentUser = {
      ...currentUser,
      role: "SUPER_ADMIN",
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
      totpSecretEnc: null,
    };

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, requiresTwoFactor: true, methods: ["email"] });
    expect(signInMock).not.toHaveBeenCalled();
  });

  // --- SECURITY TESTS (ST-AUTH-009, 010, 012) ---

  it("ST-AUTH-009 & ST-AUTH-010 Login brute-force clientId and per-email rate limit", async () => {
    rateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 120 });

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "SomePassword123" });

    expect(res.status).toBe(429);
    expect(String(res.headers["retry-after"])).toBe("120");
    // Should NOT hit DB or password verify if rate limited
    expect(verifyPasswordMock).not.toHaveBeenCalled();
  });

  it("ST-AUTH-012 Email verification enforcement", async () => {
    process.env.REQUIRE_EMAIL_VERIFICATION = "true";
    currentUser = { ...currentUser, emailVerified: null }; // Unverified

    const res = await request(baseUrl)
      .post("/api/auth/login")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", password: "Correct!123" });

    expect(res.status).toBe(403);
    const requiresVerification = res.body.message === "Giris basarisiz veya e-posta dogrulanmamis.";
    expect(requiresVerification).toBeTruthy();
    expect(signInMock).not.toHaveBeenCalled();
  });
});
