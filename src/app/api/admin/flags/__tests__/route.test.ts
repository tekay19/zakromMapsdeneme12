import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const requireAdminMock = jest.fn();
const adminErrorResponseMock = jest.fn((error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : "admin error" },
    { status: 500 }
  )
);
const readAdminFeatureFlagsMock = jest.fn();
const writeAdminFeatureFlagMock = jest.fn();
const logAuditEventMock = jest.fn(async () => undefined);
const getRequestMetaMock = jest.fn(async () => ({
  ip: "127.0.0.1",
  userAgent: "jest",
  requestId: "req-1",
  route: "/api/admin/flags",
}));

jest.mock("@/lib/auth/admin-guard", () => ({
  requireAdmin: (...args: any[]) => requireAdminMock(...args),
  adminErrorResponse: (...args: any[]) => adminErrorResponseMock(...args),
}));

jest.mock("@/lib/admin/feature-flags", () => ({
  isAdminFeatureFlagKey: (value: unknown) => value === "ff:SCRAPER_ENABLED",
  readAdminFeatureFlags: (...args: any[]) => readAdminFeatureFlagsMock(...args),
  writeAdminFeatureFlag: (...args: any[]) => writeAdminFeatureFlagMock(...args),
}));

const extractAdminStepUpPayloadMock = jest.fn((body: any) => body?.stepUp ?? null);
const requireAdminStepUpMock = jest.fn(async () => undefined);

jest.mock("@/lib/admin/step-up", () => ({
  extractAdminStepUpPayload: (...args: any[]) => extractAdminStepUpPayloadMock(...args),
  requireAdminStepUp: (...args: any[]) => requireAdminStepUpMock(...args),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: (...args: any[]) => getRequestMetaMock(...args),
}));

import { GET, POST } from "../route";

describe("admin feature flag routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      userId: "admin-1",
      role: "SUPER_ADMIN",
    });
  });

  it("lists the centralized feature flags", async () => {
    readAdminFeatureFlagsMock.mockResolvedValue([
      {
        key: "ff:SCRAPER_ENABLED",
        label: "Scraper Servisi",
        description: "Web scraping servisini ac/kapat",
        defaultValue: true,
        enabled: true,
      },
    ]);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      flags: [
        {
          key: "ff:SCRAPER_ENABLED",
          name: "ff:SCRAPER_ENABLED",
          label: "Scraper Servisi",
          description: "Web scraping servisini ac/kapat",
          defaultValue: true,
          enabled: true,
        },
      ],
    });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_feature_flags");
  });

  it("toggles a feature flag and writes an audit event", async () => {
    writeAdminFeatureFlagMock.mockResolvedValue({
      previous: {
        key: "ff:SCRAPER_ENABLED",
        label: "Scraper Servisi",
        description: "Web scraping servisini ac/kapat",
        defaultValue: true,
        enabled: true,
      },
      next: {
        key: "ff:SCRAPER_ENABLED",
        label: "Scraper Servisi",
        description: "Web scraping servisini ac/kapat",
        defaultValue: true,
        enabled: false,
      },
    });

    const response = await POST(
      new Request("http://localhost/api/admin/flags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "ff:SCRAPER_ENABLED",
          enabled: false,
          stepUp: { method: "totp", value: "123456" },
        }),
      })
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      flag: {
        key: "ff:SCRAPER_ENABLED",
        name: "ff:SCRAPER_ENABLED",
        label: "Scraper Servisi",
        description: "Web scraping servisini ac/kapat",
        defaultValue: true,
        enabled: false,
      },
    });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_feature_flags");
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        adminUserId: "admin-1",
        action: "feature_flag_update",
      })
    );
    expect(writeAdminFeatureFlagMock).toHaveBeenCalledWith("ff:SCRAPER_ENABLED", false);
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_FEATURE_FLAG_UPDATE",
        targetId: "ff:SCRAPER_ENABLED",
      })
    );
  });
});
