"use server";

import { auth } from "@/auth";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export async function getSearchHistory(limit: number = 10) {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
        throw new Error("Oturum açmanız gerekiyor.");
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

    return withTenantTransaction(userId, async (tx) =>
        tx.searchHistory.findMany({
            where: {
                userId,
                createdAt: { gte: fromDate },
            },
            orderBy: { createdAt: "desc" },
            take: Math.min(limit, 50),
        })
    );
}
