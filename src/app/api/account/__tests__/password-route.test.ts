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
  },
}));

jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: jest.fn(async () => ({ allowed: true, retryAfter: 0 })),
}));

jest.mock("@/lib/auth/request", () => ({
  getClientId: jest.fn(() => "127.0.0.1"),
  getUserAgent: jest.fn(() => "jest"),
}));

jest.mock("@/lib/auth/password", () => ({
  verifyPassword: jest.fn(),
  hashPassword: jest.fn(),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { POST, PUT } from "../password/route";

describe("/api/account/password", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue({ passwordHash: "hash" });
    (verifyPassword as any).mockResolvedValue(true);
    (hashPassword as any).mockResolvedValue("new-hash");
    (prisma.user.update as any).mockResolvedValue({ id: "user-1" });
  });

  it("rejects weak password", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "Eski123!", newPassword: "weak" }),
      })
    );

    expect(response.status).toBe(400);
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("rejects invalid current password", async () => {
    (verifyPassword as any).mockResolvedValue(false);

    const response = await POST(
      new Request("http://localhost/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "Wrong123!", newPassword: "StrongPass123!" }),
      })
    );

    expect(response.status).toBe(401);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("updates password on PUT alias", async () => {
    const response = await PUT(
      new Request("http://localhost/api/account/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "OldPass123!", newPassword: "NewPass123!" }),
      })
    );

    expect(response.status).toBe(200);
    expect(hashPassword).toHaveBeenCalledWith("NewPass123!");
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        passwordHash: "new-hash",
        failedLoginCount: 0,
        lockUntil: null,
      },
    });
  });
});
