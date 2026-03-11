import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

export async function GET() {
    try {
        await requireAdmin();

        // Set date boundaries
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        // 1. User Metrics
        const [totalUsers, newUsersThisMonth, activeSubscriptions, totalBanned] = await Promise.all([
            prisma.user.count(),
            prisma.user.count({
                where: { createdAt: { gte: startOfMonth } }
            }),
            prisma.user.count({
                where: { subscriptionTier: { in: ["STARTER", "PRO", "BUSINESS"] } }
            }),
            prisma.user.count({
                where: { banned: true }
            })
        ]);

        // 2. Transaction Metrics (This Month)
        const monthlyTransactions = await prisma.creditTransaction.aggregate({
            where: {
                createdAt: { gte: startOfMonth },
                type: { in: ["SEARCH", "DEEP_SEARCH", "PAGE_LOAD", "EXPORT"] }
            },
            _sum: { amount: true },
            _count: true
        });

        const totalCreditsSpentThisMonth = Math.abs(monthlyTransactions._sum.amount || 0);

        // 3. Estimated MRR (Basic Calculation)
        // Pricing simulation based on tiers (adjust as per actual Stripe prices)
        // FREE: $0, STARTER: $29, PRO: $79, BUSINESS: $199
        let mrr = 0;
        const tierCounts = await prisma.user.groupBy({
            by: ['subscriptionTier'],
            _count: true
        });

        const pricing: Record<string, number> = {
            "FREE": 0,
            "STARTER": 29,
            "PRO": 79,
            "BUSINESS": 199
        };

        tierCounts.forEach(t => {
            if (pricing[t.subscriptionTier]) {
                mrr += pricing[t.subscriptionTier] * t._count;
            }
        });

        return Response.json({
            users: {
                total: totalUsers,
                newThisMonth: newUsersThisMonth,
                activeSubscriptions,
                banned: totalBanned
            },
            credits: {
                spentThisMonth: totalCreditsSpentThisMonth,
                transactionCountThisMonth: monthlyTransactions._count
            },
            revenue: {
                estimatedMrr: mrr
            }
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
