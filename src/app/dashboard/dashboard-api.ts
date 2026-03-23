"use client";

import type { PlaceResult } from "@/lib/types";
import type {
  DashboardAnalyticsSummary,
  DashboardCreditHistoryItem,
  DashboardCreditSummary,
  DashboardSearchHistoryPage,
  DashboardSearchHistoryResultsResponse,
  DashboardSearchReportDetail,
  DashboardSearchReportHistoryResult,
} from "@/lib/dashboard/types";
import {
  readClientErrorCode,
  readClientErrorMessage,
  readClientErrorStatus,
  type ClientErrorLikeResponse,
} from "@/lib/api/client-errors";

type ErrorLikeResponse = ClientErrorLikeResponse;

export class DashboardApiError extends Error {
  readonly code?: string;
  readonly status?: number;
  readonly payload?: unknown;

  constructor(message: string, options?: { code?: string; status?: number; payload?: unknown }) {
    super(message);
    this.name = "DashboardApiError";
    this.code = options?.code;
    this.status = options?.status;
    this.payload = options?.payload;
  }
}

async function parseJson(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function toApiError(response: Response, payload: ErrorLikeResponse | null, fallbackMessage: string) {
  return new DashboardApiError(readClientErrorMessage(payload, fallbackMessage), {
    code: readClientErrorCode(payload),
    status: readClientErrorStatus(response, payload),
    payload,
  });
}

async function requestEnvelope<T>(url: string, init: RequestInit, fallbackMessage: string): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
  });
  const payload = (await parseJson(response)) as
    | ({ ok?: boolean; data?: T } & ErrorLikeResponse)
    | null;

  if (!response.ok || payload?.ok === false) {
    throw toApiError(response, payload, fallbackMessage);
  }

  return (payload?.data ?? payload) as T;
}

export type DashboardSearchApiResponse =
  | {
    ok: true;
    mode: "job";
    jobId: string;
    message?: string | null;
  }
  | {
    ok: true;
    mode: "data";
    data: PlaceResult[];
    nextPageToken?: string;
    effectiveSource?: "default" | "explore";
    chargedCredits?: number;
    historyId?: string;
    reportId?: string;
    credits?: number;
  }
  | {
    ok: false;
    error: string;
    code?: string;
  };

export type DashboardUnlockApiResponse = {
  ok: boolean;
  unlocked: number;
  cost: number;
  jobId: string | null;
  enqueued: number;
  skippedFree: number;
  error?: string;
};

export type DashboardVisualExportResponse = {
  jobId: string;
  used: number;
  limit: number;
};

export type DashboardWideSearchApiResponse =
  | {
    ok: true;
    mode: "job";
    jobId: string;
    message?: string | null;
    batchConfig: {
      maxDistricts: number;
      targetUnique: number;
      creditCap: number;
      maxVariants: number;
    };
  }
  | {
    ok: false;
    error: string;
    code?: string;
  };

export type DashboardGeoContext = {
  countryCode: string;
  stateCode?: string;
  cityName?: string;
};

export type DashboardRefundPayment = {
  id: string;
  kind: string;
  status: string;
  currency: string;
  amountCaptured: number;
  amountRefunded: number;
  remainingAmount: number;
  createdAt: string;
  canRequestRefund: boolean;
};

export type DashboardRefundRequest = {
  id: string;
  status: string;
  processingMode: string;
  requestedAmount: number;
  reason: string;
  adminDecisionNote: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  paymentRecord: DashboardRefundPayment;
  refundRecords: Array<{
    id: string;
    status: string;
    providerStatus: string | null;
    amount: number;
    currency: string;
    createdAt: string;
    lastError: string | null;
  }>;
};

export async function dashboardSearchRequest(payload: {
  city: string;
  keyword: string;
  pageToken?: string;
  deepSearch?: boolean;
  source?: "default" | "explore";
  geoContext?: DashboardGeoContext;
  flags?: { useMapScraper?: boolean };
}): Promise<DashboardSearchApiResponse> {
  const response = await fetch("/api/dashboard/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = (await parseJson(response)) as DashboardSearchApiResponse | null;
  if (!response.ok || (data && "ok" in data && data.ok === false)) {
    throw toApiError(response, data as ErrorLikeResponse, "Search failed.");
  }
  return (data || { ok: false, error: "Search failed." }) as DashboardSearchApiResponse;
}

export async function dashboardUnlockRequest(placeIds: string[]): Promise<DashboardUnlockApiResponse> {
  const response = await fetch("/api/dashboard/unlock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ placeIds }),
    cache: "no-store",
  });
  const data = (await response.json()) as DashboardUnlockApiResponse;
  if (!response.ok || !data?.ok) {
    throw toApiError(response, data as ErrorLikeResponse, "Email unlock failed.");
  }
  return data;
}

export async function dashboardEnrichedRequest(placeIds: string[]): Promise<Partial<PlaceResult>[]> {
  const response = await fetch("/api/dashboard/enriched", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ placeIds }),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok || !data?.ok) {
    throw toApiError(response, data as ErrorLikeResponse, "Enriched records could not be loaded.");
  }
  return (Array.isArray(data.updates) ? data.updates : []) as Partial<PlaceResult>[];
}

export async function dashboardWideSearchRequest(payload: {
  city: string;
  keyword: string;
  source?: "default" | "explore";
  flags?: { useMapScraper?: boolean };
  geoContext: DashboardGeoContext;
}): Promise<DashboardWideSearchApiResponse> {
  const response = await fetch("/api/dashboard/search/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = (await parseJson(response)) as DashboardWideSearchApiResponse | null;
  if (!response.ok || (data && "ok" in data && data.ok === false)) {
    throw toApiError(response, data as ErrorLikeResponse, "Wide search could not be started.");
  }
  return (data || { ok: false, error: "Wide search could not be started." }) as DashboardWideSearchApiResponse;
}

export async function dashboardCreditSummaryRequest(): Promise<DashboardCreditSummary> {
  return requestEnvelope<DashboardCreditSummary>(
    "/api/dashboard/credit-summary",
    { method: "GET" },
    "Credit summary could not be loaded."
  );
}

export async function dashboardLeadsRequest(limit = 150): Promise<PlaceResult[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit || 150)), 500);
  return requestEnvelope<PlaceResult[]>(
    `/api/dashboard/leads?limit=${safeLimit}`,
    { method: "GET" },
    "Lead list could not be loaded."
  );
}

export async function dashboardSearchHistoryRequest(args?: {
  limit?: number;
  offset?: number;
}): Promise<DashboardSearchHistoryPage> {
  const safeLimit = Math.min(Math.max(1, Math.floor(args?.limit || 30)), 50);
  const safeOffset = Math.max(0, Math.floor(args?.offset || 0));
  return requestEnvelope<DashboardSearchHistoryPage>(
    `/api/dashboard/search-history?limit=${safeLimit}&offset=${safeOffset}`,
    { method: "GET" },
    "Search history could not be loaded."
  );
}

export async function dashboardSearchHistoryResultsRequest(historyId: string): Promise<DashboardSearchHistoryResultsResponse> {
  return requestEnvelope<DashboardSearchHistoryResultsResponse>(
    `/api/dashboard/search-history/${encodeURIComponent(historyId)}/results`,
    { method: "GET" },
    "Search result could not be loaded."
  );
}

export async function dashboardStartExportRequest(args: {
  placeIds: string[];
  format: "csv" | "xlsx" | "json";
  includeEmails?: boolean;
}): Promise<{ jobId: string }> {
  return requestEnvelope<{ jobId: string }>(
    "/api/dashboard/export/start",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    },
    "Export could not be started."
  );
}

export async function dashboardStartVisualExportRequest(args: {
  placeIds: string[];
  format: "png" | "pdf";
}): Promise<DashboardVisualExportResponse> {
  return requestEnvelope<DashboardVisualExportResponse>(
    "/api/dashboard/visual-export/start",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    },
    "Visual export could not be started."
  );
}

export async function dashboardCreditHistoryRequest(limit = 50): Promise<DashboardCreditHistoryItem[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit || 50)), 100);
  return requestEnvelope<DashboardCreditHistoryItem[]>(
    `/api/dashboard/credit-history?limit=${safeLimit}`,
    { method: "GET" },
    "Credit history could not be loaded."
  );
}

export async function dashboardCheckoutRequest(tier: "FREE" | "STARTER" | "PRO" | "BUSINESS"): Promise<{ url?: string }> {
  return requestEnvelope<{ url?: string }>(
    "/api/dashboard/billing/checkout",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tier }),
    },
    "Checkout session could not be started."
  );
}

export async function dashboardTopupRequest(packId: "pack_1000" | "pack_5000" | "pack_20000"): Promise<{ url?: string }> {
  return requestEnvelope<{ url?: string }>(
    "/api/dashboard/billing/topup",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ packId }),
    },
    "Top-up session could not be started."
  );
}

export async function dashboardPortalRequest(): Promise<{ url?: string }> {
  return requestEnvelope<{ url?: string }>(
    "/api/dashboard/billing/portal",
    { method: "POST" },
    "Customer portal could not be opened."
  );
}

export async function dashboardAnalyticsSummaryRequest(): Promise<DashboardAnalyticsSummary> {
  return requestEnvelope<DashboardAnalyticsSummary>(
    "/api/dashboard/analytics/summary",
    { method: "GET" },
    "Analytics summary could not be loaded."
  );
}

export async function dashboardReportsHistoryRequest(args?: {
  limit?: number;
  offset?: number;
  query?: string;
}): Promise<DashboardSearchReportHistoryResult> {
  const params = new URLSearchParams();
  params.set("limit", String(Math.min(Math.max(1, Math.floor(args?.limit ?? 20)), 100)));
  params.set("offset", String(Math.max(0, Math.floor(args?.offset ?? 0))));
  if (args?.query?.trim()) params.set("query", args.query.trim());
  return requestEnvelope<DashboardSearchReportHistoryResult>(
    `/api/dashboard/reports/history?${params.toString()}`,
    { method: "GET" },
    "Report history could not be loaded."
  );
}

export async function dashboardReportDetailRequest(reportId: string): Promise<DashboardSearchReportDetail> {
  return requestEnvelope<DashboardSearchReportDetail>(
    `/api/dashboard/reports/${encodeURIComponent(reportId)}`,
    { method: "GET" },
    "Report could not be loaded."
  );
}


