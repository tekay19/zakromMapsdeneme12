"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PLANS, SubscriptionTier } from "@/lib/plans";
import { withTenantTransaction } from "@/lib/db/tenant-context";
import { applyPlanCreditFloor } from "@/lib/billing/credit-balance";

/**
 * Mock payment handler that simulates a Stripe checkout completion.
 * Only works when NEXT_PUBLIC_ENABLE_STRIPE_MOCK=true.
 */
export async function processMockPayment(params: {
  type: "subscription" | "topup";
  tier?: SubscriptionTier;
  credits?: number;
  packId?: string;
}) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Mock payments are not available in production.");
  }

  if (process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK !== "true") {
    throw new Error("Mock payments are disabled.");
  }

  const session = await auth();
  if (!session?.user?.id) throw new Error("Oturum acmaniz gerekiyor.");
  const userId = session.user.id;

  if (params.type === "subscription" && params.tier) {
    const plan = PLANS[params.tier];
    if (!plan || params.tier === "FREE") {
      throw new Error("Gecersiz plan.");
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error("Kullanici bulunamadi. Lutfen cikis yapip tekrar girin.");
    }

    const { currentCredits, nextCredits, grantedCredits } = applyPlanCreditFloor(user.credits, plan.credits);

    await withTenantTransaction(userId, async (tx: any) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          subscriptionTier: params.tier,
          credits: nextCredits,
          stripeCustomerId: `mock_cus_${userId.slice(0, 8)}`,
          stripeSubscriptionId: `mock_sub_${Date.now()}`,
          stripePriceId: `mock_price_${params.tier?.toLowerCase()}`,
          stripeCurrentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      await tx.creditTransaction.create({
        data: {
          userId,
          amount: grantedCredits,
          type: "SUBSCRIPTION_RENEWAL",
          description: `[MOCK] ${plan.name} planina gecis (+${grantedCredits} kredi)`,
          metadata: {
            mock: true,
            tier: params.tier,
            previousCredits: currentCredits,
            nextCredits,
            grantedCredits,
            planCredits: plan.credits,
            stripeSessionId: `mock_sess_${Date.now()}`,
          },
        },
      });
    });

    return { success: true, redirectUrl: "/dashboard/settings?success=true" };
  }

  if (params.type === "topup" && params.credits && params.credits > 0) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error("Kullanici bulunamadi. Lutfen cikis yapip tekrar girin.");
    }

    await withTenantTransaction(userId, async (tx: any) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          credits: { increment: params.credits! },
          stripeCustomerId: `mock_cus_${userId.slice(0, 8)}`,
        },
      });

      await tx.creditTransaction.create({
        data: {
          userId,
          amount: params.credits!,
          type: "PURCHASE",
          description: `[MOCK] Kredi yukleme (+${params.credits})`,
          metadata: {
            mock: true,
            kind: "CREDIT_TOPUP",
            packId: params.packId,
            credits: params.credits,
            stripeSessionId: `mock_sess_${Date.now()}`,
          },
        },
      });
    });

    return { success: true, redirectUrl: "/dashboard/settings?topup=success" };
  }

  throw new Error("Gecersiz odeme parametreleri.");
}
