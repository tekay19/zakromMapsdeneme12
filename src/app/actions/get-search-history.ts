"use server";

import { auth } from "@/auth";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export async function getSearchHistory(limit: number = 10, offset: number = 0) {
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

    return withTenantTransaction(userId, async (tx) => {
        const safeLimit = Math.min(Math.max(1, Math.floor(limit || 10)), 50);
        const safeOffset = Math.max(0, Math.floor(offset || 0));
        const where = {
            userId,
            createdAt: { gte: fromDate },
        };

        const [items, total] = await Promise.all([
            tx.searchHistory.findMany({
                where,
                orderBy: { createdAt: "desc" },
                take: safeLimit,
                skip: safeOffset,
            }),
            tx.searchHistory.count({ where }),
        ]);

        const nextOffset = safeOffset + items.length;
        return {
            items,
            total,
            hasMore: nextOffset < total,
            nextOffset: nextOffset < total ? nextOffset : null,
        };
    });
}
