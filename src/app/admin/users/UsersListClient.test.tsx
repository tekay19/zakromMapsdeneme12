/** @jest-environment jsdom */

import "@testing-library/jest-dom";
import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const refreshMock = jest.fn();
const pushMock = jest.fn();
const adminMutationFetchMock = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: refreshMock,
    push: pushMock,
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

import { UsersListClient } from "./UsersListClient";

function mockJsonResponse(body: unknown, ok = true) {
  return {
    ok,
    json: async () => body,
  } as any;
}

const baseProps = {
  users: [
    {
      id: "user-1",
      name: "Demo User",
      email: "demo@example.com",
      role: "USER",
      credits: 100,
      subscriptionTier: "FREE",
      banned: false,
      bannedReason: null,
      lastLoginAt: null,
      createdAt: "2026-03-19T10:00:00.000Z",
      twoFactorTotpEnabled: true,
      _count: {
        apiKeys: 0,
        searchHistory: 3,
      },
    },
  ],
  pagination: {
    page: 1,
    limit: 20,
    total: 1,
    totalPages: 1,
  },
  filters: {
    search: "",
    tier: "",
    banned: "",
  },
  adminRole: "SUPER_ADMIN",
  currentAdminId: "admin-1",
};

describe("UsersListClient tier step-up flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.confirm = jest.fn(() => true);
  });

  it("opens AdminStepUpDialog when the tier select changes", () => {
    render(<UsersListClient {...baseProps} />);

    const row = screen.getByText("demo@example.com").closest("tr");
    expect(row).not.toBeNull();

    fireEvent.change(within(row as HTMLElement).getByRole("combobox"), {
      target: { value: "PRO" },
    });

    expect(screen.getByRole("button", { name: "Dogrula ve Devam Et" })).toBeInTheDocument();
    expect(screen.getByText("Paket Degisimi")).toBeInTheDocument();
    expect(adminMutationFetchMock).not.toHaveBeenCalled();
  });

  it("submits the tier change with stepUp method/value", async () => {
    adminMutationFetchMock.mockResolvedValue(mockJsonResponse({ success: true, newTier: "PRO" }));

    render(<UsersListClient {...baseProps} />);

    const row = screen.getByText("demo@example.com").closest("tr");
    fireEvent.change(within(row as HTMLElement).getByRole("combobox"), {
      target: { value: "PRO" },
    });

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
  });

  it("keeps the modal open and shows the step-up error on STEP_UP_FAILED", async () => {
    adminMutationFetchMock.mockResolvedValue(
      mockJsonResponse({ code: "STEP_UP_FAILED", error: "Kod gecersiz." }, false)
    );

    render(<UsersListClient {...baseProps} />);

    const row = screen.getByText("demo@example.com").closest("tr");
    fireEvent.change(within(row as HTMLElement).getByRole("combobox"), {
      target: { value: "PRO" },
    });

    fireEvent.change(screen.getByPlaceholderText("Mevcut sifreniz"), {
      target: { value: "WrongPassword!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Dogrula ve Devam Et" }));

    expect(await screen.findByText("Kod gecersiz.")).toBeInTheDocument();
    expect(screen.getByText("Paket Degisimi")).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
