import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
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

jest.mock("@/lib/auth/totp", () => ({
  verifyTotp: jest.fn(),
}));

jest.mock("@/lib/auth/encryption", () => ({
  encryptSecret: jest.fn(),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/auth/encryption";
import { verifyTotp } from "@/lib/auth/totp";
import { POST } from "../2fa/totp/verify/route";

describe("/api/account/2fa/totp/verify", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (verifyTotp as any).mockReturnValue(true);
    (encryptSecret as any).mockReturnValue("encrypted-secret");
    (prisma.user.update as any).mockResolvedValue({ id: "user-1" });
  });

  it("accepts `code` payload", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/2fa/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: "plain-secret", code: "123456" }),
      })
    );

    expect(response.status).toBe(200);
    expect(verifyTotp).toHaveBeenCalledWith("123456", "plain-secret");
  });

  it("accepts legacy `token` payload", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/2fa/totp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret: "plain-secret", token: "654321" }),
      })
    );

    expect(response.status).toBe(200);
    expect(verifyTotp).toHaveBeenCalledWith("654321", "plain-secret");
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        totpSecretEnc: "encrypted-secret",
        twoFactorTotpEnabled: true,
        twoFactorEnabled: true,
      },
    });
  });
});
