"use client";

import { createContext, useCallback, useContext, useMemo, useRef } from "react";
import { DashboardDataCache, parsePositiveInt } from "@/components/dashboard/dashboard-data-cache";
import {
    dashboardAnalyticsSummaryRequest,
    dashboardCreditSummaryRequest,
    dashboardLeadsRequest,
    dashboardSearchHistoryRequest,
    dashboardReportDetailRequest,
    dashboardReportsHistoryRequest,
} from "@/app/dashboard/dashboard-api";
import type {
    DashboardAnalyticsSummary as DashboardAnalyticsSummaryType,
    DashboardCreditSummary as DashboardCreditSummaryType,
    DashboardSearchHistoryPage as DashboardSearchHistoryPageType,
    DashboardSearchReportDetail as DashboardSearchReportDetailType,
    DashboardSearchReportHistoryResult as DashboardSearchReportHistoryResultType,
} from "@/lib/dashboard/types";
import type { PlaceResult } from "@/lib/types";

type FetchOptions = { force?: boolean };
type DashboardCacheKey =
    | "creditSummary"
    | "leads"
    | "searchHistory"
    | "analyticsSummary"
    | "searchReportHistory"
    | "searchReportDetail";

type CreditSummary = DashboardCreditSummaryType;
type Leads = PlaceResult[];
type SearchHistory = DashboardSearchHistoryPageType;
type AnalyticsSummary = DashboardAnalyticsSummaryType;
type SearchReportHistory = DashboardSearchReportHistoryResultType;
type SearchReportDetail = DashboardSearchReportDetailType;

export type DashboardCreditSummary = CreditSummary;
export type DashboardLeads = Leads;
export type DashboardSearchHistory = SearchHistory;
export type DashboardAnalyticsSummary = AnalyticsSummary;
export type DashboardSearchReportHistory = SearchReportHistory;
export type DashboardSearchReportDetail = SearchReportDetail;

type DashboardDataContextValue = {
    getCreditSummary: (options?: FetchOptions) => Promise<CreditSummary>;
    getLeads: (options?: FetchOptions & { limit?: number }) => Promise<Leads>;
    getSearchHistory: (options?: FetchOptions & { limit?: number; offset?: number }) => Promise<SearchHistory>;
    getAnalyticsSummary: (options?: FetchOptions) => Promise<AnalyticsSummary>;
    getSearchReportHistory: (options?: FetchOptions & { limit?: number; offset?: number; query?: string }) => Promise<SearchReportHistory>;
    getSearchReportDetail: (reportId: string, options?: FetchOptions) => Promise<SearchReportDetail>;
    invalidate: (keys?: DashboardCacheKey[]) => void;
};

const DashboardDataContext = createContext<DashboardDataContextValue | null>(null);

export function DashboardDataProvider({ children }: { children: React.ReactNode }) {
    const ttlMs = useMemo(
        () =>
            parsePositiveInt(
                process.env.NEXT_PUBLIC_DASHBOARD_CACHE_TTL_MS || process.env.DASHBOARD_CACHE_TTL_MS,
                45000
            ),
        []
    );
    const cacheRef = useRef(new DashboardDataCache(ttlMs));
    const leadCacheKeysRef = useRef<Set<string>>(new Set());
    const searchHistoryKeysRef = useRef<Set<string>>(new Set());
    const reportHistoryKeysRef = useRef<Set<string>>(new Set());
    const reportDetailKeysRef = useRef<Set<string>>(new Set());

    const getCreditSummaryCached = useCallback(async (options?: FetchOptions) => {
        return cacheRef.current.get("creditSummary", () => dashboardCreditSummaryRequest(), {
            force: options?.force,
        });
    }, []);

    const getLeadsCached = useCallback(async (options?: FetchOptions & { limit?: number }) => {
        const limit = Math.min(Math.max(1, options?.limit ?? 150), 500);
        const leadKey = `leads:${limit}`;
        leadCacheKeysRef.current.add(leadKey);
        const resolved = await cacheRef.current.get(leadKey, async () => ({
            limit,
            data: await dashboardLeadsRequest(limit),
        }), {
            force: options?.force,
            isValid: (cached) => cached.limit === limit,
        });
        return resolved.data;
    }, []);

    const getSearchHistoryCached = useCallback(
        async (options?: FetchOptions & { limit?: number; offset?: number }) => {
            const limit = Math.min(Math.max(1, options?.limit ?? 30), 50);
            const offset = Math.max(0, options?.offset ?? 0);
            const key = `searchHistory:${limit}:${offset}`;
            searchHistoryKeysRef.current.add(key);
            return cacheRef.current.get(
                key,
                () => dashboardSearchHistoryRequest({ limit, offset }),
                { force: options?.force }
            );
        },
        []
    );

    const getAnalyticsSummaryCached = useCallback(async (options?: FetchOptions) => {
        return cacheRef.current.get("analyticsSummary", () => dashboardAnalyticsSummaryRequest(), {
            force: options?.force,
        });
    }, []);

    const getSearchReportHistoryCached = useCallback(
        async (options?: FetchOptions & { limit?: number; offset?: number; query?: string }) => {
            const limit = Math.min(Math.max(1, options?.limit ?? 20), 100);
            const offset = Math.max(0, options?.offset ?? 0);
            const query = (options?.query || "").trim();
            const key = `searchReportHistory:${limit}:${offset}:${query}`;
            reportHistoryKeysRef.current.add(key);
            return cacheRef.current.get(
                key,
                () => dashboardReportsHistoryRequest({ limit, offset, query }),
                { force: options?.force }
            );
        },
        []
    );

    const getSearchReportDetailCached = useCallback(
        async (reportId: string, options?: FetchOptions) => {
            const normalizedId = reportId.trim();
            if (!normalizedId) {
                throw new Error("Report ID is required.");
            }
            const key = `searchReportDetail:${normalizedId}`;
            reportDetailKeysRef.current.add(key);
            return cacheRef.current.get(
                key,
                () => dashboardReportDetailRequest(normalizedId),
                { force: options?.force }
            );
        },
        []
    );

    const invalidate = useCallback((keys?: DashboardCacheKey[]) => {
        if (!keys?.length) {
            cacheRef.current.invalidate();
            leadCacheKeysRef.current.clear();
            searchHistoryKeysRef.current.clear();
            reportHistoryKeysRef.current.clear();
            reportDetailKeysRef.current.clear();
            return;
        }

        const resolvedKeys = new Set<string>();
        let invalidatedLeads = false;
        let invalidatedSearchHistory = false;
        let invalidatedReportHistory = false;
        let invalidatedReportDetail = false;
        for (const key of keys) {
            if (key === "leads") {
                invalidatedLeads = true;
                for (const leadKey of leadCacheKeysRef.current) {
                    resolvedKeys.add(leadKey);
                }
                continue;
            }
            if (key === "searchHistory") {
                invalidatedSearchHistory = true;
                for (const searchHistoryKey of searchHistoryKeysRef.current) {
                    resolvedKeys.add(searchHistoryKey);
                }
                continue;
            }
            if (key === "searchReportHistory") {
                invalidatedReportHistory = true;
                for (const historyKey of reportHistoryKeysRef.current) {
                    resolvedKeys.add(historyKey);
                }
                continue;
            }
            if (key === "searchReportDetail") {
                invalidatedReportDetail = true;
                for (const detailKey of reportDetailKeysRef.current) {
                    resolvedKeys.add(detailKey);
                }
                continue;
            }
            resolvedKeys.add(key);
        }
        cacheRef.current.invalidate(Array.from(resolvedKeys));
        if (invalidatedLeads) {
            leadCacheKeysRef.current.clear();
        }
        if (invalidatedSearchHistory) {
            searchHistoryKeysRef.current.clear();
        }
        if (invalidatedReportHistory) {
            reportHistoryKeysRef.current.clear();
        }
        if (invalidatedReportDetail) {
            reportDetailKeysRef.current.clear();
        }
    }, []);

    const value = useMemo<DashboardDataContextValue>(() => ({
        getCreditSummary: getCreditSummaryCached,
        getLeads: getLeadsCached,
        getSearchHistory: getSearchHistoryCached,
        getAnalyticsSummary: getAnalyticsSummaryCached,
        getSearchReportHistory: getSearchReportHistoryCached,
        getSearchReportDetail: getSearchReportDetailCached,
        invalidate,
    }), [
        getAnalyticsSummaryCached,
        getCreditSummaryCached,
        getLeadsCached,
        getSearchHistoryCached,
        getSearchReportDetailCached,
        getSearchReportHistoryCached,
        invalidate,
    ]);

    return <DashboardDataContext.Provider value={value}>{children}</DashboardDataContext.Provider>;
}

export function useDashboardData() {
    const context = useContext(DashboardDataContext);
    if (!context) {
        throw new Error("useDashboardData must be used within DashboardDataProvider.");
    }
    return context;
}

