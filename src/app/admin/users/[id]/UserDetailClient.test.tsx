/** @jest-environment jsdom */

import "@testing-library/jest-dom";
import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const refreshMock = jest.fn();
const adminMutationFetchMock = jest.fn();

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: refreshMock,
    push: jest.fn(),
  }),
}));

jest.mock("@/hooks/use-remote-version-sync", () => ({
  useRemoteVersionSync: () => undefined,
}));

jest.mock("@/lib/panel-sync", () => ({
  redirectForAdminSyncError: jest.fn(),
}));

jest.mock("@/lib/admin/client-fetch", () => ({
  adminMutationFetch: (...args: any[]) => adminMutationFetchMock(...args),
  withAdminStepUp: (payload: Record<string, unknown> | undefined, stepUp: { method: string; value: string }) => ({
    ...(payload || {}),
    stepUp,
  }),
}));

import { UserDetailClient } from "./UserDetailClient";

function mockJsonResponse(body: unknown, ok = true) {
  return {
    ok,
    json: async () => body,
  } as any;
}

const baseProps = {
  user: {
    id: "user-1",
    name: "Demo User",
    email: "demo@example.com",
    image: null,
    role: "USER",
    credits: 100,
    subscriptionTier: "FREE",
    banned: false,
    bannedAt: null,
    bannedReason: null,
    bannedBy: null,
    lastLoginAt: null,
    lastLoginIp: null,
    lastLoginUserAgent: null,
    twoFactorEnabled: true,
    twoFactorTotpEnabled: true,
    twoFactorEmailEnabled: false,
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    createdAt: "2026-03-19T10:00:00.000Z",
    updatedAt: "2026-03-19T10:00:00.000Z",
  },
  transactions: [],
  searchHistory: [],
  apiKeys: [],
  auditLogs: [],
  adminRole: "SUPER_ADMIN",
};

describe("UserDetailClient tier step-up flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.confirm = jest.fn(() => true);
  });

  it("routes tier changes through the step-up dialog and refreshes on success", async () => {
    adminMutationFetchMock.mockResolvedValue(mockJsonResponse({ success: true, newTier: "PRO" }));

    render(<UserDetailClient {...baseProps} />);

    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "PRO" },
    });

    expect(screen.getByText("Paket Degisimi")).toBeInTheDocument();
    expect(adminMutationFetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("Mevcut sifreniz"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Dogrula ve Devam Et" }));

    await waitFor(() => {
      expect(adminMutationFetchMock).toHaveBeenCalledWith(
        "/api/admin/users/user-1/tier",
        expect.objectContaining({
          method: "POST",
          json: {
            tier: "PRO",
            stepUp: {
              method: "password",
              value: "Password123!",
            },
          },
        })
      );
    });
    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalled();
    });
  });

  it("treats STEP_UP_FAILED as a modal error instead of a normal page error", async () => {
    adminMutationFetchMock.mockResolvedValue(
      mockJsonResponse({ code: "STEP_UP_FAILED", error: "TOTP hatali." }, false)
    );

    render(<UserDetailClient {...baseProps} />);

    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "PRO" },
    });

    fireEvent.change(screen.getByPlaceholderText("Mevcut sifreniz"), {
      target: { value: "BadPassword!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Dogrula ve Devam Et" }));

    expect(await screen.findByText("TOTP hatali.")).toBeInTheDocument();
    expect(screen.getByText("Paket Degisimi")).toBeInTheDocument();
    expect(screen.queryByText("Hata olustu.")).not.toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
