import { beforeEach, describe, expect, it, jest } from "@jest/globals";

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

const prismaMock = {
  user: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  apiKey: {
    updateMany: jest.fn(),
  },
  creditTransaction: {
    create: jest.fn(),
  },
  $transaction: jest.fn(async (operations: Array<Promise<unknown>>) => Promise.all(operations)),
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

import { POST as banUserPost } from "../[id]/ban/route";
import { POST as adjustCreditsPost } from "../[id]/credits/route";
import { PUT as changeRolePut } from "../[id]/role/route";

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
    prismaMock.$transaction.mockImplementation(async (operations: Array<Promise<unknown>>) => Promise.all(operations));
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
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "admin-1",
        action: "ADMIN_BAN_USER",
      })
    );
  });

  it("records credit adjustments through the secured mutation flow", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "user-2",
      email: "user2@example.com",
      credits: 100,
    });
    prismaMock.user.update.mockResolvedValue({ credits: 150 });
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
    expect(invalidateUserSessionsMock).toHaveBeenCalledWith("user-2", { rotateSessionNonce: true });
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_ROLE_CHANGE",
      })
    );
  });
});
