import type { PlaceResult } from "@/lib/types";
import type { SearchReportSnapshotV1 } from "@/lib/analysis/search-report-snapshot";

export type DashboardReportStatus = "READY" | "SOURCE_EXPIRED" | "FAILED";

export interface DashboardCreditHistoryItem {
  id: string;
  amount: number;
  type: string;
  description: string | null;
  metadata: unknown;
  createdAt: string | Date;
}

export interface DashboardCreditSummary {
  currentCredits: number;
  subscriptionTier: string | null;
  monthlyUsage: {
    totalSpent: number;
    transactionCount: number;
  };
  usageByType: Array<{
    type: string;
    spent: number;
    count: number;
  }>;
  apiUsage: {
    spend: number;
    limit: number;
    state: string;
    usageRatio: number;
  };
}

export interface DashboardApiKeyStatus {
  hasKey: boolean;
  activeKey?: {
    id: string;
    fingerprint: string;
    scopes: string[];
    rateLimitPerMin: number;
    expiresAt: string | Date;
    lastUsedAt?: string | Date | null;
    createdAt: string | Date;
  } | null;
}

export interface DashboardSearchHistoryItem {
  id: string;
  userId: string;
  city: string;
  keyword: string;
  resultCount: number;
  createdAt: string | Date;
}

export type DashboardHistoryResultsSource =
  | "redis_p1"
  | "db_p1"
  | "deep_list_cache"
  | "deep_query_index"
  | "search_report"
  | "none";

export interface DashboardSearchHistoryResultsResponse {
  success: boolean;
  fromCache?: boolean;
  city?: string;
  keyword?: string;
  isDeep?: boolean;
  results?: {
    places: PlaceResult[];
    nextPageToken?: string;
  };
  expired?: boolean;
  message?: string;
  resolvedFrom?: DashboardHistoryResultsSource;
}

export interface DashboardScrapeMetrics {
  successRate: number;
  completed: number;
  failed: number;
  skipped: number;
  emptyCompleted: number;
  avgDurationMs: number;
}

export interface DashboardAnalyticsSummary {
  totalSearches: number;
  totalReports: number;
  readyReports: number;
  sourceExpiredReports: number;
  failedReports: number;
  averageOpportunityScore: number;
  lastReportAt: string | Date | null;
  lastReadyReportId: string | null;
  schemaReady: boolean;
  schemaWarning?: string;
  scrapeMetrics: DashboardScrapeMetrics;
}

export interface DashboardSearchReportHistoryItem {
  id: string;
  searchHistoryId: string;
  city: string;
  keyword: string;
  status: DashboardReportStatus;
  reportVersion: number;
  createdAt: string | Date;
  errorReason: string | null;
  opportunityScore: number | null;
}

export interface DashboardSearchReportHistoryResult {
  items: DashboardSearchReportHistoryItem[];
  total: number;
  hasMore: boolean;
  nextOffset: number | null;
  schemaReady: boolean;
  schemaWarning?: string;
}

export interface DashboardSearchReportDetail {
  id: string;
  searchHistoryId: string;
  city: string;
  keyword: string;
  status: DashboardReportStatus;
  reportVersion: number;
  createdAt: string | Date;
  updatedAt: string | Date;
  errorReason: string | null;
  opportunityScore: number | null;
  snapshot: SearchReportSnapshotV1 | null;
}
