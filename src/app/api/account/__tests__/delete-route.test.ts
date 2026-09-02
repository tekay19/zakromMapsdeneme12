import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    userStepUpSession: {
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
      create: jest.fn(),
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
}));

jest.mock("@/lib/auth/encryption", () => ({
  decryptSecret: jest.fn(),
}));

jest.mock("@/lib/auth/totp", () => ({
  verifyTotp: jest.fn(),
}));

jest.mock("@/lib/auth/email-otp", () => ({
  issueEmailOtp: jest.fn(async () => undefined),
  verifyEmailOtp: jest.fn(),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

jest.mock("@/lib/account/delete-user", () => ({
  deleteUserAccount: jest.fn(async () => undefined),
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { issueEmailOtp, verifyEmailOtp } from "@/lib/auth/email-otp";
import { deleteUserAccount } from "@/lib/account/delete-user";
import { DELETE, POST } from "../delete/route";

describe("/api/account/delete", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (verifyPassword as any).mockResolvedValue(true);
    (verifyEmailOtp as any).mockResolvedValue(true);
    (prisma.user.delete as any).mockResolvedValue({ id: "user-1" });
    (prisma.userStepUpSession.deleteMany as any).mockResolvedValue({ count: 0 });
    (prisma.userStepUpSession.create as any).mockResolvedValue({ id: "step-up-1", method: "password" });
  });

  it("validates confirm text", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "WRONG" }),
      })
    );

    expect(response.status).toBe(400);
  });

  it("requests two-factor challenge for passwordless users", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      email: "user@test.com",
      passwordHash: null,
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: false,
      totpSecretEnc: null,
      sessionNonce: "nonce-1",
    });

    const response = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      })
    );

    expect(response.status).toBe(428);
    const json = await response.json();
    expect(json.code).toBe("STEP_UP_REQUIRED");
    expect(json.availableMethods).toEqual(["email"]);
    expect(json.secondaryMethods).toEqual(["email"]);
    expect(issueEmailOtp).toHaveBeenCalledWith("user-1", "user@test.com", 10, "STEP_UP");
    expect(deleteUserAccount).not.toHaveBeenCalled();
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it("deletes account when password verification succeeds", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      email: "user@test.com",
      passwordHash: "hash",
      twoFactorEnabled: false,
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
      totpSecretEnc: null,
      sessionNonce: "nonce-1",
    });

    const response = await POST(
      new Request("http://localhost/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE", password: "Pass123!" }),
      })
    );

    expect(response.status).toBe(200);
    // Deletion must go through the shared helper that also clears the RESTRICT-protected ledger rows.
    expect(deleteUserAccount).toHaveBeenCalledWith("user-1");
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it("supports DELETE alias with legacy `code` payload", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      email: "user@test.com",
      passwordHash: null,
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: false,
      totpSecretEnc: null,
      sessionNonce: "nonce-1",
    });

    const response = await DELETE(
      new Request("http://localhost/api/account/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE", code: "123456" }),
      })
    );

    expect(response.status).toBe(200);
    expect(verifyEmailOtp).toHaveBeenCalledWith("user-1", "123456", "STEP_UP");
    expect(deleteUserAccount).toHaveBeenCalledWith("user-1");
  });
});
