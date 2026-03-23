/** @jest-environment jsdom */

import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";

const getCreditSummaryMock = jest.fn(() => new Promise(() => {}));
const invalidateMock = jest.fn();

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, ...rest }: any) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

jest.mock("next/navigation", () => ({
  useSearchParams: () => ({
    get: () => null,
  }),
}));

jest.mock("next/dynamic", () => ({
  __esModule: true,
  default: () =>
    function DynamicStub() {
      return null;
    },
}));

jest.mock("framer-motion", () => {
  const React = require("react");
  const make = (tag: string) =>
    React.forwardRef(function MotionStub(props: any, ref: any) {
      const {
        children,
        initial,
        animate,
        exit,
        transition,
        layout,
        variants,
        whileHover,
        whileTap,
        whileInView,
        viewport,
        ...rest
      } = props;
      void initial;
      void animate;
      void exit;
      void transition;
      void layout;
      void variants;
      void whileHover;
      void whileTap;
      void whileInView;
      void viewport;
      return React.createElement(tag, { ref, ...rest }, children);
    });
  const motion = new Proxy(
    {},
    {
      get: (_target, prop) => make(typeof prop === "string" ? prop : "div"),
    }
  );
  return {
    motion,
    AnimatePresence: ({ children }: any) => <>{children}</>,
  };
});

jest.mock("@/components/PlaceDetailModal", () => ({
  PlaceDetailModal: () => null,
}));

jest.mock("@/components/SearchForm", () => ({
  SearchForm: () => <div data-testid="search-form-stub" />,
}));

jest.mock("@/components/dashboard/EnrichmentWaitBadge", () => ({
  EnrichmentWaitBadge: () => null,
}));

jest.mock("@/components/dashboard/DashboardDataProvider", () => ({
  useDashboardData: () => ({
    getCreditSummary: getCreditSummaryMock,
    invalidate: invalidateMock,
  }),
}));

jest.mock("@/app/dashboard/dashboard-api", () => ({
  DashboardApiError: class DashboardApiError extends Error {},
  dashboardEnrichedRequest: jest.fn(async () => []),
  dashboardSearchRequest: jest.fn(async () => ({ ok: false })),
  dashboardSearchHistoryResultsRequest: jest.fn(async () => ({ success: false })),
  dashboardStartExportRequest: jest.fn(async () => ({ jobId: "export-test" })),
  dashboardStartVisualExportRequest: jest.fn(async () => ({ jobId: "visual-test", used: 1, limit: 3 })),
  dashboardWideSearchRequest: jest.fn(async () => ({ ok: false })),
  dashboardUnlockRequest: jest.fn(async () => ({ ok: false })),
}));

jest.mock("@/app/dashboard/use-enrichment-sse", () => ({
  useEnrichmentSSE: () => ({ connected: true }),
}));

import DashboardClient from "@/app/dashboard/DashboardClient";
import { clearUnlockJobSession, saveUnlockJobSession } from "@/app/dashboard/unlock-job-session";

describe("DashboardClient unlock progress seed", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    (global as any).fetch = jest.fn();
  });

  afterEach(() => {
    clearUnlockJobSession();
  });

  it("renders restored unlock progress on first paint without a %0 flash", () => {
    const nowMs = Date.now();
    saveUnlockJobSession({
      jobId: "job-dashboard-1",
      placeIds: ["p-1", "p-2"],
      source: "dashboard",
      startedAtMs: nowMs - 12_000,
      savedAtMs: nowMs,
      progress: {
        totalTargets: 10,
        processed: 4,
        completed: 3,
        failed: 0,
        skipped: 1,
        withEmail: 2,
        unlocked: 1,
        cost: 10,
        startedAtMs: nowMs - 12_000,
        updatedAtMs: nowMs,
      },
    });

    render(<DashboardClient />);

    expect(screen.getByText("%40")).toBeInTheDocument();
    expect(screen.queryByText("%0")).not.toBeInTheDocument();
    expect(screen.getByText("Email Enrichment")).toBeInTheDocument();
  });
});
