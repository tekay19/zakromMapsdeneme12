import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    twoFactorRecoveryCode: {
      count: jest.fn(async () => 0),
    },
    auditLog: {
      findMany: jest.fn(async () => []),
    },
  },
}));

jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: jest.fn(async () => ({ allowed: true, retryAfter: 0 })),
}));

jest.mock("@/lib/auth/request", () => ({
  getClientId: jest.fn(() => "127.0.0.1"),
  getUserAgent: jest.fn(() => "jest"),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";
import { GET, PATCH, PUT } from "../profile/route";

describe("/api/account/profile", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
  });

  it("returns selected profile fields with hasPassword", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      name: "Semih",
      email: "semih@test.com",
      emailVerified: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      lastLoginAt: new Date("2026-02-01T00:00:00.000Z"),
      lastLoginIp: "10.0.0.1",
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: false,
      passwordHash: "hash",
    });

    const response = await GET(new Request("http://localhost/api/account/profile"));
    expect(response.status).toBe(200);

    const json = await response.json();
    expect(json.ok).toBe(true);
    expect(json.profile).toMatchObject({
      name: "Semih",
      email: "semih@test.com",
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: false,
      hasPassword: true,
    });
    expect((json.profile as any).passwordHash).toBeUndefined();
  });

  it("updates name on PATCH", async () => {
    (prisma.user.update as any).mockResolvedValue({ id: "user-1" });

    const response = await PATCH(
      new Request("http://localhost/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "  Yeni Isim  " }),
      })
    );

    expect(response.status).toBe(200);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { name: "Yeni Isim" },
    });
    expect(logAuditEvent).toHaveBeenCalled();
  });

  it("supports PUT alias for profile update", async () => {
    (prisma.user.update as any).mockResolvedValue({ id: "user-1" });

    const response = await PUT(
      new Request("http://localhost/api/account/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Ali" }),
      })
    );

    expect(response.status).toBe(200);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { name: "Ali" },
    });
  });
});
