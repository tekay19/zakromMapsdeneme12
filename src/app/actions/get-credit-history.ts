"use server";

import { auth } from "@/auth";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export interface CreditHistoryItem {
    id: string;
    amount: number;
    type: string;
    description: string | null;
    metadata: any;
    createdAt: Date;
}

export async function getCreditHistory(limit: number = 50): Promise<CreditHistoryItem[]> {
    const session = await auth();
    if (!session?.user?.id) {
        throw new Error("Oturum açmanız gerekiyor.");
    }
    const userId = session.user.id;

    const transactions = await withTenantTransaction(userId, async (tx) =>
        tx.creditTransaction.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            take: Math.min(limit, 100),
            select: {
                id: true,
                amount: true,
                type: true,
                description: true,
                metadata: true,
                createdAt: true
            }
        })
    );

    return transactions;
}

export async function getCreditSummary() {
    const session = await auth();
    if (!session?.user?.id) {
        throw new Error("Oturum açmanız gerekiyor.");
    }
    const userId = session.user.id;

    const user = await withTenantTransaction(userId, async (tx) =>
        tx.user.findUnique({
            where: { id: userId },
            select: { credits: true, subscriptionTier: true }
        })
    );

    if (!user) throw new Error("Kullanıcı bulunamadı.");

    // Get usage stats for current month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [monthlyUsage, usageByType] = await withTenantTransaction(userId, async (tx) =>
        Promise.all([
            tx.creditTransaction.aggregate({
                where: {
                    userId,
                    createdAt: { gte: startOfMonth },
                    amount: { lt: 0 }
                },
                _sum: { amount: true },
                _count: { id: true }
            }),
            tx.creditTransaction.groupBy({
                by: ["type"],
                where: {
                    userId,
                    createdAt: { gte: startOfMonth },
                    amount: { lt: 0 }
                },
                _sum: { amount: true },
                _count: { id: true }
            }),
        ])
    );

    // --- API Usage & Guardrails ---
    // Redis can be transiently unavailable during heavy queue traffic.
    // Keep dashboard summary responsive by failing open to safe defaults.
    let userSpend = 0;
    let spendCeiling = 0;
    let guardrailState: string = "NORMAL";

    try {
        const { redis } = await import("@/lib/redis");
        const { getGuardrailState, calculatePlanSpendCeiling } = await import("@/lib/billing/economics");
        const { PLANS, resolveSubscriptionTier } = await import("@/lib/plans");

        const date = new Date().toISOString().split("T")[0];
        const month = date.slice(0, 7);
        const userSpendKey = `google:spend:user:${userId}:month:${month}`;

        const redisReadTimeoutMs = Math.max(300, Number(process.env.REDIS_READ_TIMEOUT_MS || 1200));
        const userSpendRaw = await Promise.race([
            redis.get(userSpendKey),
            new Promise<string | null>((resolve) => setTimeout(() => resolve(null), redisReadTimeoutMs)),
        ]).catch(() => null);

        userSpend = Number(userSpendRaw || 0);
        const tier = resolveSubscriptionTier(user.subscriptionTier);
        const plan = PLANS[tier] || PLANS.FREE;
        const planPrice = Number((plan.price || "0").replace(/[^0-9.]/g, "")) || 0;
        spendCeiling = calculatePlanSpendCeiling(planPrice);
        guardrailState = getGuardrailState(userSpend, spendCeiling);
    } catch {
        userSpend = 0;
        spendCeiling = 0;
        guardrailState = "NORMAL";
    }

    return {
        currentCredits: user.credits,
        subscriptionTier: user.subscriptionTier,
        monthlyUsage: {
            totalSpent: Math.abs(monthlyUsage._sum.amount || 0),
            transactionCount: monthlyUsage._count.id
        },
        usageByType: usageByType.map(t => ({
            type: t.type,
            spent: Math.abs(t._sum.amount || 0),
            count: t._count.id
        })),
        apiUsage: {
            spend: userSpend,
            limit: spendCeiling,
            state: guardrailState,
            usageRatio: spendCeiling > 0 ? (userSpend / spendCeiling) : 0
        }
    };
}
