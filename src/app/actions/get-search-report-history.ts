"use server";

import { auth } from "@/auth";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { extractOpportunityScore } from "@/lib/analysis/search-report-snapshot";
import { isMissingSearchReportTableError } from "@/lib/prisma-error-guards";
import type { Prisma } from "@prisma/client";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export type SearchReportHistoryItem = {
    id: string;
    searchHistoryId: string;
    city: string;
    keyword: string;
    status: "READY" | "SOURCE_EXPIRED" | "FAILED";
    reportVersion: number;
    createdAt: Date;
    errorReason: string | null;
    opportunityScore: number | null;
};

export type SearchReportHistoryResult = {
    items: SearchReportHistoryItem[];
    total: number;
    hasMore: boolean;
    nextOffset: number | null;
    schemaReady: boolean;
    schemaWarning?: string;
};

export async function getSearchReportHistory(input?: {
    limit?: number;
    offset?: number;
    query?: string;
}): Promise<SearchReportHistoryResult> {
    const schemaWarningMessage = "Report history is temporarily unavailable while a migration is pending.";
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
        throw new Error("You need to sign in.");
    }

    const user = await withTenantTransaction(userId, async (tx) =>
        tx.user.findUnique({
            where: { id: userId },
            select: { subscriptionTier: true },
        })
    );
    const tier = resolveSubscriptionTier(user?.subscriptionTier);
    const plan = PLANS[tier] || PLANS.FREE;

    const limit = Math.min(Math.max(1, input?.limit ?? 20), 100);
    const offset = Math.max(0, input?.offset ?? 0);
    const query = input?.query?.trim() || "";
    const fromDate = new Date(Date.now() - plan.maxHistoryDays * 24 * 60 * 60 * 1000);

    const where: Prisma.SearchReportWhereInput = {
        userId,
        searchHistory: {
            createdAt: { gte: fromDate },
        },
    };
    if (query) {
        where.OR = [
            { searchHistory: { city: { contains: query, mode: "insensitive" } } },
            { searchHistory: { keyword: { contains: query, mode: "insensitive" } } },
        ];
    }

    let total = 0;
    let schemaReady = true;
    let schemaWarning: string | undefined;
    let reports: Array<{
        id: string;
        searchHistoryId: string;
        status: "READY" | "SOURCE_EXPIRED" | "FAILED";
        reportVersion: number;
        createdAt: Date;
        errorReason: string | null;
        snapshot: Prisma.JsonValue | null;
        searchHistory: {
            city: string;
            keyword: string;
        };
    }> = [];

    try {
        [total, reports] = await withTenantTransaction(userId, async (tx) =>
            Promise.all([
                tx.searchReport.count({ where }),
                tx.searchReport.findMany({
                    where,
                    include: {
                        searchHistory: {
                            select: {
                                city: true,
                                keyword: true,
                            },
                        },
                    },
                    orderBy: { createdAt: "desc" },
                    skip: offset,
                    take: limit,
                }),
            ])
        );
    } catch (error) {
        if (!isMissingSearchReportTableError(error)) {
            throw error;
        }
        schemaReady = false;
        schemaWarning = schemaWarningMessage;
        console.warn("[SearchReportFallback]", {
            action: "getSearchReportHistory",
            userId,
            prismaCode: (error as { code?: string })?.code || "UNKNOWN",
            timestamp: new Date().toISOString(),
        });
    }

    const items: SearchReportHistoryItem[] = reports.map((report) => ({
        id: report.id,
        searchHistoryId: report.searchHistoryId,
        city: report.searchHistory.city,
        keyword: report.searchHistory.keyword,
        status: report.status,
        reportVersion: report.reportVersion,
        createdAt: report.createdAt,
        errorReason: report.errorReason,
        opportunityScore: extractOpportunityScore(report.snapshot),
    }));

    return {
        items,
        total,
        hasMore: offset + items.length < total,
        nextOffset: offset + items.length < total ? offset + items.length : null,
        schemaReady,
        schemaWarning,
    };
}
