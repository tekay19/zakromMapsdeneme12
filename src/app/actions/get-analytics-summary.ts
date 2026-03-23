"use server";

import { auth } from "@/auth";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { extractOpportunityScore } from "@/lib/analysis/search-report-snapshot";
import { isMissingSearchReportTableError } from "@/lib/prisma-error-guards";
import type { Prisma } from "@prisma/client";
import { normalizeScrapeStatus } from "@/lib/scraper/status";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export type ScrapeMetrics = {
    successRate: number;
    completed: number;
    failed: number;
    skipped: number;
    emptyCompleted: number;
    avgDurationMs: number;
};

export type AnalyticsSummary = {
    totalSearches: number;
    totalReports: number;
    readyReports: number;
    sourceExpiredReports: number;
    failedReports: number;
    averageOpportunityScore: number;
    lastReportAt: Date | null;
    lastReadyReportId: string | null;
    schemaReady: boolean;
    schemaWarning?: string;
    scrapeMetrics: ScrapeMetrics;
};

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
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
    const fromDate = new Date(Date.now() - plan.maxHistoryDays * 24 * 60 * 60 * 1000);

    const searchWhere: Prisma.SearchHistoryWhereInput = {
        userId,
        createdAt: { gte: fromDate },
    };
    const reportWhere: Prisma.SearchReportWhereInput = {
        userId,
        searchHistory: {
            createdAt: { gte: fromDate },
        },
    };

    const totalSearches = await withTenantTransaction(userId, async (tx) =>
        tx.searchHistory.count({ where: searchWhere })
    );
    const leadScrapeRows = await withTenantTransaction(userId, async (tx) =>
        tx.lead.findMany({
            where: {
                userId,
                updatedAt: { gte: fromDate },
            },
            select: {
                place: {
                    select: {
                        scrapeStatus: true,
                        scrapeDurationMs: true,
                        emails: true,
                    },
                },
            },
        })
    );
    let schemaReady = true;
    let schemaWarning: string | undefined;
    let reports: Array<{
        id: string;
        status: "READY" | "SOURCE_EXPIRED" | "FAILED";
        snapshot: Prisma.JsonValue | null;
        createdAt: Date;
    }> = [];

    try {
        reports = await withTenantTransaction(userId, async (tx) =>
            tx.searchReport.findMany({
                where: reportWhere,
                select: {
                    id: true,
                    status: true,
                    snapshot: true,
                    createdAt: true,
                },
                orderBy: { createdAt: "desc" },
                take: 5000,
            })
        );
    } catch (error) {
        if (!isMissingSearchReportTableError(error)) {
            throw error;
        }
        schemaReady = false;
        schemaWarning = schemaWarningMessage;
        console.warn("[SearchReportFallback]", {
            action: "getAnalyticsSummary",
            userId,
            prismaCode: (error as { code?: string })?.code || "UNKNOWN",
            timestamp: new Date().toISOString(),
        });
    }

    const readyReports = reports.filter((report) => report.status === "READY");
    const sourceExpiredReports = reports.filter((report) => report.status === "SOURCE_EXPIRED").length;
    const failedReports = reports.filter((report) => report.status === "FAILED").length;

    const readyScores = readyReports
        .map((report) => extractOpportunityScore(report.snapshot))
        .filter((score): score is number => typeof score === "number");

    const averageOpportunityScore = readyScores.length
        ? Math.round((readyScores.reduce((acc, curr) => acc + curr, 0) / readyScores.length) * 10) / 10
        : 0;

    let completed = 0;
    let failed = 0;
    let skipped = 0;
    let emptyCompleted = 0;
    const completedDurations: number[] = [];

    for (const row of leadScrapeRows) {
        const status = normalizeScrapeStatus(row.place.scrapeStatus, "FAILED");
        if (status === "COMPLETED") {
            completed += 1;
            const emailCount = Array.isArray(row.place.emails) ? row.place.emails.length : 0;
            if (emailCount === 0) {
                emptyCompleted += 1;
            }
            const durationMs = Number(row.place.scrapeDurationMs || 0);
            if (Number.isFinite(durationMs) && durationMs > 0) {
                completedDurations.push(durationMs);
            }
        } else if (status === "FAILED") {
            failed += 1;
        } else if (status === "SKIPPED") {
            skipped += 1;
        }
    }

    const terminalDenominator = completed + failed;
    const successRate = terminalDenominator > 0
        ? Math.round((completed / terminalDenominator) * 1000) / 10
        : 0;
    const avgDurationMs = completedDurations.length > 0
        ? Math.round(completedDurations.reduce((acc, cur) => acc + cur, 0) / completedDurations.length)
        : 0;

    return {
        totalSearches,
        totalReports: reports.length,
        readyReports: readyReports.length,
        sourceExpiredReports,
        failedReports,
        averageOpportunityScore,
        lastReportAt: reports[0]?.createdAt || null,
        lastReadyReportId: readyReports[0]?.id || null,
        schemaReady,
        schemaWarning,
        scrapeMetrics: {
            successRate,
            completed,
            failed,
            skipped,
            emptyCompleted,
            avgDurationMs,
        },
    };
}
