import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { CommandCenterClient } from "./CommandCenterClient";

export default async function AdminDashboard() {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const h24 = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
        totalUsers,
        todayUsers,
        todayCreditsSpent,
        todaySearches,
        totalPlaces,
        failedScrapes24h,
        usersByTier,
        failedWebhooks,
        recentTransactions,
        recentAuditLogs,
    ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
        prisma.creditTransaction.aggregate({
            _sum: { amount: true },
            where: { amount: { lt: 0 }, createdAt: { gte: todayStart } },
        }),
        prisma.searchHistory.count({ where: { createdAt: { gte: todayStart } } }),
        prisma.place.count(),
        prisma.place.count({
            where: { scrapeStatus: "FAILED", scrapeLastAttemptAt: { gte: h24 } },
        }),
        prisma.user.groupBy({
            by: ["subscriptionTier"],
            _count: { id: true },
        }),
        prisma.stripeWebhookEvent.count({
            where: { lastError: { not: null }, processedAt: null },
        }),
        prisma.creditTransaction.findMany({
            orderBy: { createdAt: "desc" },
            take: 8,
            select: {
                id: true,
                amount: true,
                type: true,
                description: true,
                createdAt: true,
                user: { select: { email: true, name: true } },
            },
        }),
        prisma.auditLog.findMany({
            orderBy: { createdAt: "desc" },
            take: 8,
            select: {
                id: true,
                action: true,
                createdAt: true,
                ip: true,
                user: { select: { email: true, name: true } },
            },
        }),
    ]);

    // MRR calc
    const tierPrices: Record<string, number> = { STARTER: 39, PRO: 129, BUSINESS: 349 };
    const mrr = usersByTier.reduce((sum, t) => {
        return sum + (tierPrices[t.subscriptionTier] || 0) * t._count.id;
    }, 0);

    return (
        <CommandCenterClient
            stats={{
                totalUsers,
                todayUsers,
                todayCreditsSpent: Math.abs(todayCreditsSpent._sum.amount || 0),
                todaySearches,
                totalPlaces,
                failedScrapes24h,
                failedWebhooks,
                mrr,
                usersByTier: usersByTier.map((t) => ({
                    tier: t.subscriptionTier,
                    count: t._count.id,
                })),
            }}
            recentTransactions={recentTransactions.map((t) => ({
                ...t,
                createdAt: t.createdAt.toISOString(),
            }))}
            recentAuditLogs={recentAuditLogs.map((l) => ({
                ...l,
                createdAt: l.createdAt.toISOString(),
            }))}
        />
    );
}
