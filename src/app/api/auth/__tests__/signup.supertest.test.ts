import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import request from "supertest";
import type http from "node:http";

import { createFetchRouteServer } from "@/test-utils/supertest-fetch-route";

const users = new Map<string, any>();
const auditEvents: any[] = [];

const prismaMock = {
  user: {
    findUnique: jest.fn(async ({ where }: any) => users.get(where.email) ?? null),
    create: jest.fn(async ({ data }: any) => {
      const created = {
        id: `user-${users.size + 1}`,
        ...data,
      };
      users.set(created.email, created);
      return created;
    }),
  },
  emailVerificationToken: {
    create: jest.fn(async ({ data }: any) => ({ id: "evt-1", ...data })),
  },
};

const rateLimitMock = jest.fn(async () => ({ allowed: true, retryAfter: 60 }));
const hashPasswordMock = jest.fn(async (password: string) => `hashed:${password}`);
const sendVerificationEmailMock = jest.fn(async () => undefined);
const logAuditEventMock = jest.fn(async (event: any) => {
  auditEvents.push(event);
});

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

jest.mock("@/lib/auth/password", () => ({
  hashPassword: hashPasswordMock,
}));

jest.mock("@/lib/auth/tokens", () => ({
  generateToken: jest.fn(() => ({ token: "plain-token", tokenHash: "hashed-token" })),
}));

jest.mock("@/lib/auth/request", () => ({
  getAppUrl: jest.fn(() => "http://localhost:3000"),
  getClientId: jest.fn(() => "client-1"),
  getUserAgent: jest.fn(() => "jest-supertest"),
}));

jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: (...args: any[]) => rateLimitMock(...args),
}));

jest.mock("@/lib/auth/email", () => ({
  sendVerificationEmail: (...args: any[]) => sendVerificationEmailMock(...args),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

import { POST } from "../signup/route";

describe("Supertest integration: POST /api/auth/signup", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeEach(async () => {
    jest.clearAllMocks();
    users.clear();
    auditEvents.length = 0;
    delete process.env.REQUIRE_EMAIL_VERIFICATION;
    rateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 60 });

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

  it("creates a user with hashed password and FREE defaults", async () => {
    const res = await request(baseUrl)
      .post("/api/auth/signup")
      .set("content-type", "application/json")
      .send({
        email: "alice@example.com",
        password: "VeryStrong!123",
        name: "Alice",
      });

    const created = users.get("alice@example.com");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true });
    expect(created).toBeTruthy();
    expect(created.passwordHash).toBe("hashed:VeryStrong!123");
    expect(created.subscriptionTier).toBe("FREE");
    expect(typeof created.credits).toBe("number");
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: "SIGNUP_SUCCESS" })
    );
  });

  it("returns 409 for duplicate email and does not create another user", async () => {
    users.set("dup@example.com", {
      id: "user-existing",
      email: "dup@example.com",
      credits: 20,
      subscriptionTier: "FREE",
    });

    const res = await request(baseUrl)
      .post("/api/auth/signup")
      .set("content-type", "application/json")
      .send({
        email: "dup@example.com",
        password: "VeryStrong!123",
        name: "Dup",
      });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ ok: false });
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(users.size).toBe(1);
  });

  it("returns 429 when rate limit blocks signup and avoids DB writes", async () => {
    rateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 17 });

    const res = await request(baseUrl)
      .post("/api/auth/signup")
      .set("content-type", "application/json")
      .send({
        email: "rate@example.com",
        password: "VeryStrong!123",
        name: "Rate",
      });

    expect(res.status).toBe(429);
    expect(String(res.headers["retry-after"])).toBe("17");
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.user.create).not.toHaveBeenCalled();
    expect(users.size).toBe(0);
  });
});
