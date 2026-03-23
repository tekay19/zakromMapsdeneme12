/** @jest-environment jsdom */

import "@testing-library/jest-dom";
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";

const getLeadsMock = jest.fn(async () => []);
const invalidateMock = jest.fn();
const dashboardSearchHistoryRequestMock = jest.fn(async () => ({
  items: [],
  total: 0,
  hasMore: false,
  nextOffset: null,
}));

jest.mock("next/dynamic", () => ({
  __esModule: true,
  default: () =>
    function DynamicStub() {
      return null;
    },
}));

jest.mock("@/components/dashboard/DashboardDataProvider", () => ({
  useDashboardData: () => ({
    getLeads: getLeadsMock,
    getSearchHistory: (...args: unknown[]) =>
      dashboardSearchHistoryRequestMock(...args),
    invalidate: invalidateMock,
  }),
}));

jest.mock("@/components/dashboard/EnrichmentWaitBadge", () => ({
  EnrichmentWaitBadge: () => null,
}));

jest.mock("@/app/dashboard/dashboard-api", () => ({
  dashboardEnrichedRequest: jest.fn(async () => []),
  dashboardSearchHistoryRequest: (...args: unknown[]) =>
    dashboardSearchHistoryRequestMock(...args),
  dashboardSearchHistoryResultsRequest: jest.fn(async () => ({
    success: false,
  })),
  dashboardSearchRequest: jest.fn(async () => ({ ok: false })),
  dashboardStartExportRequest: jest.fn(async () => ({ jobId: "export-test" })),
  dashboardStartVisualExportRequest: jest.fn(async () => ({
    jobId: "visual-test",
    used: 1,
    limit: 3,
  })),
  dashboardUnlockRequest: jest.fn(async () => ({
    ok: false,
    error: "not-used",
  })),
}));

jest.mock("@/app/dashboard/use-enrichment-sse", () => ({
  useEnrichmentSSE: () => ({ connected: true }),
}));

import LeadsPage from "@/app/dashboard/leads/page";
import {
  clearUnlockJobSession,
  saveUnlockJobSession,
} from "@/app/dashboard/unlock-job-session";

describe("LeadsPage unlock restore UI", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-02-25T12:00:00.000Z"));
    jest.clearAllMocks();
    window.localStorage.clear();
    (global as any).fetch = jest.fn();
  });

  afterEach(() => {
    clearUnlockJobSession();
    cleanup();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("restores unlock progress from session and shows non-empty progress status", async () => {
    const nowMs = Date.now();
    saveUnlockJobSession({
      jobId: "job-restore-1",
      placeIds: ["p-1"],
      source: "leads",
      startedAtMs: nowMs - 10_000,
      savedAtMs: nowMs,
      progress: {
        totalTargets: 10,
        processed: 4,
        completed: 3,
        failed: 1,
        skipped: 0,
        withEmail: 2,
        unlocked: 1,
        cost: 5,
        startedAtMs: nowMs - 10_000,
        updatedAtMs: nowMs,
      },
    });

    render(<LeadsPage />);

    expect(
      await screen.findByText("Background email enrichment was restored."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Status: running/)).toBeInTheDocument();
    expect(screen.getByText(/%40/)).toBeInTheDocument();
    expect(screen.queryByText(/^%0$/)).not.toBeInTheDocument();
  });

  it("updates stalled and last-update indicators over time without SSE events", async () => {
    const nowMs = Date.now();
    saveUnlockJobSession({
      jobId: "job-restore-2",
      placeIds: ["p-2"],
      source: "leads",
      startedAtMs: nowMs - 20_000,
      savedAtMs: nowMs,
      progress: {
        totalTargets: 10,
        processed: 2,
        completed: 1,
        failed: 0,
        skipped: 0,
        withEmail: 1,
        unlocked: 1,
        cost: 5,
        startedAtMs: nowMs - 20_000,
        updatedAtMs: nowMs,
      },
    });

    render(<LeadsPage />);

    expect(
      await screen.findByText("Background email enrichment was restored."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Status: running/)).toBeInTheDocument();
    expect(screen.getByText(/Updated 0s ago/)).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(46_000);
    });

    expect(screen.getByText(/Status: stalled/)).toBeInTheDocument();
    expect(screen.getByText(/Updated 46s ago/)).toBeInTheDocument();
  });
});
