"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PLANS } from "@/lib/plans";
import { revalidatePath } from "next/cache";
import { applyPlanCreditFloor } from "@/lib/billing/credit-balance";

/**
 * Update a user's subscription tier.
 * Only the user themselves can call this action (self-service tier change).
 * Admin tier changes go through /api/admin/users/[id]/tier instead.
 */
export async function updateUserTier(userId: string, tier: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Oturum acmaniz gerekiyor." };
  }

  if (session.user.id !== userId) {
    return { success: false, error: "Bu islemi yapmaya yetkiniz yok." };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { credits: true },
    });
    if (!user) {
      return { success: false, error: "Kullanici bulunamadi." };
    }

    const planCredits = (PLANS[tier as keyof typeof PLANS] || PLANS.FREE).credits;
    const { nextCredits } = applyPlanCreditFloor(user.credits, planCredits);

    await prisma.user.update({
      where: { id: userId },
      data: {
        subscriptionTier: tier,
        credits: nextCredits,
      },
    });
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Failed to update user tier:", error);
    return { success: false, error: "Tier guncelleme hatasi." };
  }
}
