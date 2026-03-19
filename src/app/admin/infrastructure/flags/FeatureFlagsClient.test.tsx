/** @jest-environment jsdom */

import "@testing-library/jest-dom";
import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const adminMutationFetchMock = jest.fn();

jest.mock("@/lib/admin/client-fetch", () => ({
  adminMutationFetch: (...args: any[]) => adminMutationFetchMock(...args),
  withAdminStepUp: (payload: Record<string, unknown> | undefined, stepUp: { method: string; value: string }) => ({
    ...(payload || {}),
    stepUp,
  }),
}));

import { FeatureFlagsClient } from "./FeatureFlagsClient";

function mockJsonResponse(body: unknown, ok = true) {
  return {
    ok,
    json: async () => body,
  } as any;
}

const flags = [
  {
    key: "ff:SCRAPER_ENABLED",
    label: "Scraper Servisi",
    description: "Web scraping servisini ac/kapat",
    defaultValue: true,
    enabled: false,
  },
];

describe("FeatureFlagsClient step-up flow", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.confirm = jest.fn(() => true);
  });

  it("does not post immediately and opens the step-up dialog first", () => {
    render(<FeatureFlagsClient flags={flags} />);

    const row = screen.getByText("Scraper Servisi").closest("div")?.parentElement?.parentElement;
    expect(row).not.toBeNull();
    const toggleButton = within(row as HTMLElement).getAllByRole("button")[0];

    fireEvent.click(toggleButton);

    expect(screen.getByText("Feature Flag Degisikligi")).toBeInTheDocument();
    expect(adminMutationFetchMock).not.toHaveBeenCalled();
  });

  it("submits with stepUp payload and updates local state on success", async () => {
    adminMutationFetchMock.mockResolvedValue(mockJsonResponse({ success: true }));

    render(<FeatureFlagsClient flags={flags} />);

    const row = screen.getByText("Scraper Servisi").closest("div")?.parentElement?.parentElement;
    expect(row).not.toBeNull();
    const toggleButton = within(row as HTMLElement).getAllByRole("button")[0] as HTMLButtonElement;
    expect(toggleButton.className).toContain("bg-foreground/20");

    fireEvent.click(toggleButton);
    fireEvent.change(screen.getByPlaceholderText("Mevcut sifreniz"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Dogrula ve Devam Et" }));

    await waitFor(() => {
      expect(adminMutationFetchMock).toHaveBeenCalledWith(
        "/api/admin/infrastructure/flags",
        expect.objectContaining({
          method: "POST",
          json: {
            key: "ff:SCRAPER_ENABLED",
            enabled: true,
            stepUp: {
              method: "password",
              value: "Password123!",
            },
          },
        })
      );
    });

    await waitFor(() => {
      const updatedToggleButton = within(row as HTMLElement).getAllByRole("button")[0] as HTMLButtonElement;
      expect(updatedToggleButton.className).toContain("bg-green-500");
    });
  });

  it("keeps local state unchanged and shows an error on STEP_UP_FAILED", async () => {
    adminMutationFetchMock.mockResolvedValue(
      mockJsonResponse({ code: "STEP_UP_FAILED", error: "Step-up basarisiz." }, false)
    );

    render(<FeatureFlagsClient flags={flags} />);

    const row = screen.getByText("Scraper Servisi").closest("div")?.parentElement?.parentElement;
    expect(row).not.toBeNull();
    const toggleButton = within(row as HTMLElement).getAllByRole("button")[0] as HTMLButtonElement;
    fireEvent.click(toggleButton);
    fireEvent.change(screen.getByPlaceholderText("Mevcut sifreniz"), {
      target: { value: "BadPassword!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Dogrula ve Devam Et" }));

    expect(await screen.findByText("Step-up basarisiz.")).toBeInTheDocument();
    const unchangedToggleButton = within(row as HTMLElement).getAllByRole("button")[0] as HTMLButtonElement;
    expect(unchangedToggleButton.className).toContain("bg-foreground/20");
    expect(screen.getByText("Feature Flag Degisikligi")).toBeInTheDocument();
  });
});
