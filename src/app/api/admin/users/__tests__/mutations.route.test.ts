import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("server-only", () => ({}));

const requireAdminMock = jest.fn();
const adminErrorResponseMock = jest.fn((error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : "admin error" },
    { status: 500 }
  )
);
const getSuperAdminEmailsMock = jest.fn(() => ["ops@example.com"]);
const canBecomeSuperAdminMock = jest.fn(() => true);

const extractAdminStepUpPayloadMock = jest.fn((body: any) => body?.stepUp ?? null);
const readOptionalAdminJsonBodyMock = jest.fn(async (request: Request) => {
  try {
    return await request.json();
  } catch {
    return {};
  }
});
const requireAdminStepUpMock = jest.fn(async () => undefined);

const prismaMock: any = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
  apiKey: {
    updateMany: jest.fn(),
  },
  creditTransaction: {
    create: jest.fn(),
  },
  $transaction: jest.fn(async (operations: any) =>
    typeof operations === "function" ? operations(prismaMock) : Promise.all(operations)
  ),
};

const logAuditEventMock = jest.fn(async () => undefined);
const invalidateUserSessionsMock = jest.fn(async () => undefined);
const sendAdminAlertEmailMock = jest.fn(async () => undefined);

jest.mock("@/lib/auth/admin-guard", () => ({
  requireAdmin: (...args: any[]) => requireAdminMock(...args),
  adminErrorResponse: (...args: any[]) => adminErrorResponseMock(...args),
  getSuperAdminEmails: (...args: any[]) => getSuperAdminEmailsMock(...args),
  canBecomeSuperAdmin: (...args: any[]) => canBecomeSuperAdminMock(...args),
}));

jest.mock("@/lib/admin/step-up", () => ({
  extractAdminStepUpPayload: (...args: any[]) => extractAdminStepUpPayloadMock(...args),
  readOptionalAdminJsonBody: (...args: any[]) => readOptionalAdminJsonBodyMock(...args),
  requireAdminStepUp: (...args: any[]) => requireAdminStepUpMock(...args),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

jest.mock("@/lib/auth/session-lifecycle", () => ({
  invalidateUserSessions: (...args: any[]) => invalidateUserSessionsMock(...args),
}));

jest.mock("@/lib/auth/email", () => ({
  sendAdminAlertEmail: (...args: any[]) => sendAdminAlertEmailMock(...args),
}));

jest.mock("@/lib/auth/password", () => ({
  hashPassword: jest.fn(async () => "hashed-password"),
}));

import { POST as createUserPost } from "../route";
import { POST as banUserPost } from "../[id]/ban/route";
import { POST as adjustCreditsPost } from "../[id]/credits/route";
import { PUT as changeRolePut } from "../[id]/role/route";
import { POST as changeTierPost } from "../[id]/tier/route";

describe("admin user mutation routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      userId: "admin-1",
      role: "SUPER_ADMIN",
      email: "admin@example.com",
    });
    getSuperAdminEmailsMock.mockReturnValue(["ops@example.com"]);
    canBecomeSuperAdminMock.mockReturnValue(true);
    prismaMock.$transaction.mockImplementation(async (operations: any) =>
      typeof operations === "function" ? operations(prismaMock) : Promise.all(operations)
    );
    prismaMock.auditLog.create.mockResolvedValue({ id: "audit-1" });
  });

  it("creates admin-managed users with signup-equivalent email 2FA and plan credits", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({
      id: "user-3",
      name: "Business User",
      email: "business@example.com",
      role: "USER",
      credits: 7500,
      subscriptionTier: "BUSINESS",
      createdAt: new Date("2026-03-23T00:00:00.000Z"),
    });

    const response = await createUserPost(
      new Request("http://localhost/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Business User",
          email: "business@example.com",
          password: "StrongPass123!",
          subscriptionTier: "BUSINESS",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          subscriptionTier: "BUSINESS",
          credits: 7500,
          twoFactorEnabled: true,
          twoFactorEmailEnabled: true,
          twoFactorTotpEnabled: false,
        }),
      })
    );
  });

  it("requires step-up and rotates sessions when banning a user", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-2",
      email: "user2@example.com",
      role: "USER",
      banned: false,
    });
    prismaMock.user.update.mockResolvedValue({ id: "user-2", banned: true });
    prismaMock.apiKey.updateMany.mockResolvedValue({ count: 2 });

    const response = await banUserPost(
      new Request("http://localhost/api/admin/users/user-2/ban", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reason: "fraud activity",
          stepUp: { method: "totp", value: "123456" },
        }),
      }),
      { params: Promise.resolve({ id: "user-2" }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_user_status");
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        adminUserId: "admin-1",
        action: "user_ban",
        payload: { method: "totp", value: "123456" },
      })
    );
    expect(invalidateUserSessionsMock).toHaveBeenCalledWith("user-2", { rotateSessionNonce: true });
    // Banning must also disable the legacy public API credential, not just ApiKey rows.
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-2" },
        data: expect.objectContaining({ banned: true, apiKeyHash: null }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "admin-1",
        action: "ADMIN_BAN_USER",
      })
    );
  });

  it("rejects a deduction that would overdraw the balance changed by a concurrent spend", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-2",
      email: "user2@example.com",
      credits: 100, // stale: the balance dropped to 20 before the deduction ran
    });
    // The guarded atomic update finds no row with credits >= 80 any more.
    prismaMock.user.updateMany.mockResolvedValue({ count: 0 });

    const response = await adjustCreditsPost(
      new Request("http://localhost/api/admin/users/user-2/credits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amount: -80,
          reason: "chargeback",
          stepUp: { password: "CorrectHorseBatteryStaple!" },
        }),
      }),
      { params: Promise.resolve({ id: "user-2" }) }
    );

    expect(response.status).toBe(400);
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "user-2", credits: { gte: 80 } }),
        data: { credits: { increment: -80 } },
      })
    );
    expect(prismaMock.creditTransaction.create).not.toHaveBeenCalled();
  });

  it("records credit adjustments through the secured mutation flow", async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce({ id: "user-2", email: "user2@example.com", credits: 100 })
      .mockResolvedValueOnce({ credits: 150 });
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.creditTransaction.create.mockResolvedValue({ id: "txn-1" });

    const response = await adjustCreditsPost(
      new Request("http://localhost/api/admin/users/user-2/credits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          amount: 50,
          reason: "manual bonus",
          stepUp: { password: "CorrectHorseBatteryStaple!" },
        }),
      }),
      { params: Promise.resolve({ id: "user-2" }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      previousCredits: 100,
      newCredits: 150,
    });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_user_credits");
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "user_credits",
        payload: { password: "CorrectHorseBatteryStaple!" },
      })
    );
    expect(prismaMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "user-2",
          amount: 50,
          type: "BONUS",
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_CREDIT_ADJUST",
      })
    );
    expect(sendAdminAlertEmailMock).toHaveBeenCalled();
  });

  it("invalidates active sessions after a privileged role change", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-2",
      email: "eligible@example.com",
      role: "USER",
      twoFactorTotpEnabled: false,
    });
    prismaMock.user.update.mockResolvedValue({
      id: "user-2",
      role: "SUPER_ADMIN",
    });

    const response = await changeRolePut(
      new Request("http://localhost/api/admin/users/user-2/role", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          role: "SUPER_ADMIN",
          stepUp: { method: "totp", value: "654321" },
        }),
      }),
      { params: Promise.resolve({ id: "user-2" }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      previousRole: "USER",
      newRole: "SUPER_ADMIN",
    });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_user_roles");
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "role_change",
        payload: { method: "totp", value: "654321" },
      })
    );
    expect(canBecomeSuperAdminMock).toHaveBeenCalledWith("eligible@example.com");
    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: "user-2" },
      data: {
        role: "SUPER_ADMIN",
        twoFactorEnabled: true,
        twoFactorEmailEnabled: true,
        twoFactorTotpEnabled: false,
      },
    });
    expect(invalidateUserSessionsMock).toHaveBeenCalledWith("user-2", { rotateSessionNonce: true });
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_ROLE_CHANGE",
      })
    );
  });

  it("aligns credits to the target tier floor and enables email 2FA during tier upgrades", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      subscriptionTier: "FREE",
      credits: 50,
      email: "user2@example.com",
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
      stripeSubscriptionId: null,
      stripeCustomerId: null,
    });
    prismaMock.user.update.mockResolvedValue({
      id: "user-2",
      subscriptionTier: "BUSINESS",
      credits: 7500,
    });

    const response = await changeTierPost(
      new Request("http://localhost/api/admin/users/user-2/tier", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tier: "BUSINESS",
          stepUp: { method: "totp", value: "112233" },
        }),
      }),
      { params: Promise.resolve({ id: "user-2" }) }
    );

    expect(response.status).toBe(200);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-2" },
        data: expect.objectContaining({
          subscriptionTier: "BUSINESS",
          credits: 7500,
          twoFactorEnabled: true,
          twoFactorEmailEnabled: true,
          twoFactorTotpEnabled: false,
        }),
      })
    );
    expect(prismaMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "user-2",
          amount: 7450,
          type: "ADMIN_ADJUSTMENT",
          metadata: expect.objectContaining({
            source: "admin_tier_change",
            previousValue: "FREE",
            newValue: "BUSINESS",
            previousCredits: 50,
            newCredits: 7500,
          }),
        }),
      })
    );
    expect(invalidateUserSessionsMock).toHaveBeenCalledWith("user-2", { rotateSessionNonce: true });
  });
});
