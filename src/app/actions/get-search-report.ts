"use server";

import { auth } from "@/auth";
import type { SearchReportSnapshotV1 } from "@/lib/analysis/search-report-snapshot";
import { extractOpportunityScore } from "@/lib/analysis/search-report-snapshot";
import { normalizeSearchReportSnapshot } from "@/lib/analysis/normalize-search-report-snapshot";
import { isMissingSearchReportTableError } from "@/lib/prisma-error-guards";
import type { Prisma } from "@prisma/client";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export type SearchReportDetail = {
    id: string;
    searchHistoryId: string;
    city: string;
    keyword: string;
    status: "READY" | "SOURCE_EXPIRED" | "FAILED";
    reportVersion: number;
    createdAt: Date;
    updatedAt: Date;
    errorReason: string | null;
    opportunityScore: number | null;
    snapshot: SearchReportSnapshotV1 | null;
};

export async function getSearchReport(reportId: string): Promise<SearchReportDetail> {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
        throw new Error("Oturum açmanız gerekiyor.");
    }
    if (!reportId?.trim()) {
        throw new Error("Rapor kimliği gerekli.");
    }

    let report: Prisma.SearchReportGetPayload<{
        include: {
            searchHistory: {
                select: {
                    city: true;
                    keyword: true;
                };
            };
        };
    }> | null = null;
    try {
        report = await withTenantTransaction(userId, async (tx) =>
            tx.searchReport.findFirst({
                where: {
                    id: reportId,
                    userId,
                },
                include: {
                    searchHistory: {
                        select: {
                            city: true,
                            keyword: true,
                        },
                    },
                },
            })
        );
    } catch (error) {
        if (!isMissingSearchReportTableError(error)) {
            throw error;
        }
        console.warn("[SearchReportFallback]", {
            action: "getSearchReport",
            userId,
            prismaCode: (error as { code?: string })?.code || "UNKNOWN",
            timestamp: new Date().toISOString(),
        });
        throw new Error("Rapor altyapısı güncelleniyor. Veritabanı migration işlemi gerekiyor.");
    }

    if (!report) {
        throw new Error("Rapor bulunamadı.");
    }

    const snapshot = normalizeSearchReportSnapshot(report.snapshot as SearchReportSnapshotV1 | null);
    return {
        id: report.id,
        searchHistoryId: report.searchHistoryId,
        city: report.searchHistory.city,
        keyword: report.searchHistory.keyword,
        status: report.status,
        reportVersion: report.reportVersion,
        createdAt: report.createdAt,
        updatedAt: report.updatedAt,
        errorReason: report.errorReason,
        opportunityScore: extractOpportunityScore(report.snapshot),
        snapshot,
    };
}
