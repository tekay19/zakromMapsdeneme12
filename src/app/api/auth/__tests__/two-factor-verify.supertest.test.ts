import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import request from "supertest";
import type http from "node:http";

import { createFetchRouteServer } from "@/test-utils/supertest-fetch-route";

let currentUser: any = null;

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

const signInMock = jest.fn(async () => "/admin");
const rateLimitMock = jest.fn(async () => ({ allowed: true, retryAfter: 60 }));
const issueNewSessionNonceMock = jest.fn(async () => "session-nonce-1");
const logAuditEventMock = jest.fn(async () => undefined);

jest.mock("next-auth", () => ({
  AuthError: class MockAuthError extends Error {},
}));

jest.mock("@/auth", () => ({
  signIn: (...args: any[]) => signInMock(...args),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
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

jest.mock("@/lib/auth/session-lifecycle", () => ({
  issueNewSessionNonce: (...args: any[]) => issueNewSessionNonceMock(...args),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

jest.mock("@/lib/auth/email", () => ({
  sendLoginAlertEmail: jest.fn(async () => undefined),
}));

jest.mock("@/lib/auth/email-otp", () => ({
  OtpRateLimitError: MockOtpRateLimitError,
}));

import { POST } from "../2fa/verify/route";

describe("Supertest integration: POST /api/auth/2fa/verify", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    jest.clearAllMocks();

    currentUser = {
      id: "user-1",
      failedLoginCount: 0,
      lockUntil: null,
      lastLoginIp: null,
      lastLoginUserAgent: null,
      role: "SUPER_ADMIN",
    };

    rateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 60 });
    signInMock.mockResolvedValue("/admin");
    issueNewSessionNonceMock.mockResolvedValue("session-nonce-1");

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
    if (!address || typeof address === "string") {
      throw new Error("Server did not start");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("forwards the selected 2FA method and the login challenge to credentials sign-in", async () => {
    const res = await request(baseUrl)
      .post("/api/auth/2fa/verify")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", code: "123456", method: "email", challenge: "challenge-token-1" });

    expect(res.status).toBe(200);
    expect(signInMock).toHaveBeenCalledWith(
      "credentials",
      expect.objectContaining({
        email: "user@example.com",
        otp: "123456",
        otpMethod: "email",
        challenge: "challenge-token-1",
        redirect: false,
      })
    );
  });

  it("rejects a verification attempt without a login challenge before touching sign-in", async () => {
    const res = await request(baseUrl)
      .post("/api/auth/2fa/verify")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", code: "123456", method: "email" });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("LOGIN_CHALLENGE_REQUIRED");
    expect(signInMock).not.toHaveBeenCalled();
  });

  it("returns 429 when email OTP verification is rate limited", async () => {
    signInMock.mockRejectedValueOnce(
      new MockOtpRateLimitError(
        "Cok fazla basarisiz deneme. Lutfen 5 dakika sonra tekrar deneyin.",
        300,
        "OTP_VERIFY_RATE_LIMITED"
      )
    );

    const res = await request(baseUrl)
      .post("/api/auth/2fa/verify")
      .set("content-type", "application/json")
      .send({ email: "user@example.com", code: "123456", method: "email", challenge: "challenge-token-1" });

    expect(res.status).toBe(429);
    expect(String(res.headers["retry-after"])).toBe("300");
    expect(res.body.code).toBe("OTP_VERIFY_RATE_LIMITED");
  });
});
