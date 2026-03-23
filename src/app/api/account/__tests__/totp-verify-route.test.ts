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

jest.mock("@/lib/auth/totp", () => ({
  verifyTotp: jest.fn(),
}));

jest.mock("@/lib/auth/encryption", () => ({
  encryptSecret: jest.fn(),
  decryptSecret: jest.fn(),
}));

jest.mock("@/lib/auth/password", () => ({
  verifyPassword: jest.fn(),
}));

jest.mock("@/lib/auth/recovery-code", () => ({
  countRemainingRecoveryCodes: jest.fn(async () => 0),
  replaceRecoveryCodes: jest.fn(async () => ["AAAA-BBBB", "CCCC-DDDD"]),
  verifyRecoveryCode: jest.fn(async () => false),
}));

jest.mock("@/lib/auth/session-lifecycle", () => ({
  invalidateUserSessions: jest.fn(async () => undefined),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyPassword } from "@/lib/auth/password";
import { verifyTotp } from "@/lib/auth/totp";
import { POST } from "../2fa/totp/verify/route";

describe("/api/account/2fa/totp/verify", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (verifyTotp as any).mockReturnValue(true);
    (verifyPassword as any).mockResolvedValue(true);
    (decryptSecret as any).mockReturnValue("plain-secret");
    // Return pending secret (twoFactorTotpEnabled=false means setup was done but not verified)
    (prisma.user.findUnique as any).mockResolvedValue({
      email: "user@test.com",
      passwordHash: "hash",
      twoFactorEnabled: false,
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
      totpSecretEnc: "encrypted-pending-secret",
      sessionNonce: "nonce-1",
    });
    (prisma.userStepUpSession.deleteMany as any).mockResolvedValue({ count: 0 });
    (prisma.userStepUpSession.create as any).mockResolvedValue({ id: "step-up-1", method: "password" });
    (prisma.user.update as any).mockResolvedValue({ id: "user-1" });
  });

  it("reads pending secret from DB and enables TOTP", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/2fa/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "123456", stepUp: { password: "Pass123!" } }),
      })
    );

    expect(response.status).toBe(200);
    expect(decryptSecret).toHaveBeenCalledWith("encrypted-pending-secret");
    expect(verifyTotp).toHaveBeenCalledWith("123456", "plain-secret");
    // Verify only enables TOTP — does not re-write totpSecretEnc (already stored by setup)
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        twoFactorEmailEnabled: false,
        twoFactorTotpEnabled: true,
        twoFactorEnabled: true,
      },
    });
  });

  it("falls back to client-provided secret for backward compat", async () => {
    // Simulate no pending secret in DB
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
      new Request("http://localhost/api/account/2fa/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: "client-secret", token: "654321", stepUp: { password: "Pass123!" } }),
      })
    );

    expect(response.status).toBe(200);
    expect(verifyTotp).toHaveBeenCalledWith("654321", "client-secret");
  });
});
