import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

export async function GET() {
    try {
        await requireAdmin();

        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const h24 = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        const [
            totalUsers,
            todayUsers,
            totalCreditsSpent,
            todayCreditsSpent,
            todaySearches,
            totalPlaces,
            scrapedPlaces,
            failedScrapes,
            usersByTier,
            usersByRole,
            recentTransactions,
            failedWebhooks,
        ] = await Promise.all([
            // Total users
            prisma.user.count(),
            // Today's new users
            prisma.user.count({ where: { createdAt: { gte: todayStart } } }),
            // Total credits spent (negative amounts)
            prisma.creditTransaction.aggregate({
                _sum: { amount: true },
                where: { amount: { lt: 0 } },
            }),
            // Today's credits spent
            prisma.creditTransaction.aggregate({
                _sum: { amount: true },
                where: { amount: { lt: 0 }, createdAt: { gte: todayStart } },
            }),
            // Today's search count
            prisma.searchHistory.count({ where: { createdAt: { gte: todayStart } } }),
            // Total places
            prisma.place.count(),
            // Scraped places
            prisma.place.count({ where: { scrapeStatus: "COMPLETED" } }),
            // Failed scrapes (last 24h)
            prisma.place.count({
                where: { scrapeStatus: "FAILED", scrapeLastAttemptAt: { gte: h24 } },
            }),
            // Users by tier
            prisma.user.groupBy({
                by: ["subscriptionTier"],
                _count: { id: true },
            }),
            // Users by role
            prisma.user.groupBy({
                by: ["role"],
                _count: { id: true },
            }),
            // Recent credit transactions (last 10)
            prisma.creditTransaction.findMany({
                orderBy: { createdAt: "desc" },
                take: 10,
                select: {
                    id: true,
                    amount: true,
                    type: true,
                    description: true,
                    createdAt: true,
                    user: { select: { email: true, name: true } },
                },
            }),
            // Failed webhooks
            prisma.stripeWebhookEvent.count({
                where: { lastError: { not: null }, processedAt: null },
            }),
        ]);

        // MRR calculation
        const tierPrices: Record<string, number> = {
            STARTER: 39,
            PRO: 129,
            BUSINESS: 349,
        };
        const mrr = usersByTier.reduce((sum, tier) => {
            return sum + (tierPrices[tier.subscriptionTier] || 0) * tier._count.id;
        }, 0);

        return Response.json({
            overview: {
                totalUsers,
                todayUsers,
                totalCreditsSpent: Math.abs(totalCreditsSpent._sum.amount || 0),
                todayCreditsSpent: Math.abs(todayCreditsSpent._sum.amount || 0),
                todaySearches,
                totalPlaces,
                scrapedPlaces,
                failedScrapes,
                failedWebhooks,
                mrr,
            },
            usersByTier: usersByTier.map((t) => ({
                tier: t.subscriptionTier,
                count: t._count.id,
            })),
            usersByRole: usersByRole.map((r) => ({
                role: r.role,
                count: r._count.id,
            })),
            recentTransactions,
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
