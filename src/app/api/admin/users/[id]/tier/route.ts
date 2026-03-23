import { isAdminSubscriptionTier } from "@/lib/admin/constants";
import { applyPlanCreditFloor } from "@/lib/billing/credit-balance";
import { getDefaultCreditsForTier } from "@/lib/admin/user-management";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";
import { buildTwoFactorStateUpdate } from "@/lib/auth/two-factor";
import { prisma } from "@/lib/prisma";

async function syncStripeSubscription(userId: string, newTier: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { stripeSubscriptionId: true, stripeCustomerId: true },
  });

  if (!user?.stripeSubscriptionId || !user?.stripeCustomerId) return null;
  if (!process.env.STRIPE_SECRET_KEY) return null;

  try {
    const { getStripe } = await import("@/lib/stripe");
    const stripe = getStripe();

    if (newTier === "FREE") {
      // Downgrade to FREE: cancel subscription
      await stripe.subscriptions.cancel(user.stripeSubscriptionId);
      await prisma.user.update({
        where: { id: userId },
        data: {
          stripeSubscriptionId: null,
          stripePriceId: null,
          stripeCurrentPeriodEnd: null,
        },
      });
      return "cancelled";
    }

    // For paid tiers, update the subscription to the new price
    const priceEnvMap: Record<string, string> = {
      STARTER: "STRIPE_STARTER_PRICE_ID",
      PRO: "STRIPE_PRO_PRICE_ID",
      BUSINESS: "STRIPE_BUSINESS_PRICE_ID",
    };
    const priceId = process.env[priceEnvMap[newTier] ?? ""]?.trim();
    if (!priceId) return null;

    const subscription = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
    if (subscription.status === "canceled" || subscription.status === "incomplete_expired") {
      // Subscription already ended — clear DB fields
      await prisma.user.update({
        where: { id: userId },
        data: {
          stripeSubscriptionId: null,
          stripePriceId: null,
          stripeCurrentPeriodEnd: null,
        },
      });
      return null;
    }

    // Update subscription item to new price
    const currentItem = subscription.items.data[0];
    if (currentItem) {
      await stripe.subscriptions.update(user.stripeSubscriptionId, {
        items: [{ id: currentItem.id, price: priceId }],
        proration_behavior: "create_prorations",
      });
      await prisma.user.update({
        where: { id: userId },
        data: { stripePriceId: priceId },
      });
      return "updated";
    }

    return null;
  } catch (error) {
    console.error(`[Admin] Stripe sync failed for user ${userId}:`, error);
    return null;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin("manage_user_tiers");
    const { id } = await params;

    const body = await readOptionalAdminJsonBody(request);

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "tier_change",
      payload: extractAdminStepUpPayload(body),
      request,
    });

    const { tier, resetCreditsToPlanDefault } = body;

    if (!isAdminSubscriptionTier(tier)) {
      return Response.json({ error: "Gecersiz paket secimi." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        subscriptionTier: true,
        credits: true,
        email: true,
        twoFactorEmailEnabled: true,
        twoFactorTotpEnabled: true,
      },
    });

    if (!user) {
      return Response.json({ error: "Kullanici bulunamadi." }, { status: 404 });
    }

    const shouldAlignCreditsToPlan = resetCreditsToPlanDefault !== false;
    const planCredits = getDefaultCreditsForTier(tier);
    const { nextCredits } = applyPlanCreditFloor(user.credits, planCredits);
    const creditDelta = shouldAlignCreditsToPlan ? nextCredits - user.credits : 0;
    const nextTwoFactorState =
      user.twoFactorEmailEnabled || user.twoFactorTotpEnabled
        ? null
        : buildTwoFactorStateUpdate({
            twoFactorEmailEnabled: true,
            twoFactorTotpEnabled: user.twoFactorTotpEnabled,
          });

    await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: {
          subscriptionTier: tier,
          ...(shouldAlignCreditsToPlan ? { credits: nextCredits } : {}),
          ...(nextTwoFactorState ?? {}),
        },
      }),
      prisma.creditTransaction.create({
        data: {
          userId: id,
          amount: creditDelta,
          type: "ADMIN_ADJUSTMENT",
          description: `Admin paket degisimi: ${user.subscriptionTier} -> ${tier}`,
          metadata: {
            source: "admin_tier_change",
            targetUserId: id,
            targetEmail: user.email,
            adminId: admin.userId,
            adminEmail: admin.email,
            previousValue: user.subscriptionTier,
            newValue: tier,
            previousCredits: user.credits,
            newCredits: shouldAlignCreditsToPlan ? nextCredits : user.credits,
            grantedCredits: creditDelta,
            creditAlignmentMode: shouldAlignCreditsToPlan ? "PLAN_FLOOR" : "PRESERVE_BALANCE",
            enabledEmailTwoFactor: Boolean(nextTwoFactorState?.twoFactorEmailEnabled),
          },
        },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: admin.userId,
          actorRole: admin.role,
          action: "ADMIN_TIER_CHANGE",
          result: "success",
          ip: request.headers.get("x-forwarded-for") || "",
          targetType: "user",
          targetId: id,
          metadata: {
            targetUserId: id,
            targetEmail: user.email,
            previousValue: user.subscriptionTier,
            newValue: tier,
            previousCredits: user.credits,
            newCredits: shouldAlignCreditsToPlan ? nextCredits : user.credits,
            creditAlignmentMode: shouldAlignCreditsToPlan ? "PLAN_FLOOR" : "PRESERVE_BALANCE",
            enabledEmailTwoFactor: Boolean(nextTwoFactorState?.twoFactorEmailEnabled),
          },
        },
      }),
    ]);

    if (nextTwoFactorState) {
      await invalidateUserSessions(id, { rotateSessionNonce: true });
    }

    // Sync Stripe subscription in background (non-blocking)
    const stripeResult = await syncStripeSubscription(id, tier);

    return Response.json({
      success: true,
      newTier: tier,
      credits: shouldAlignCreditsToPlan ? nextCredits : user.credits,
      emailTwoFactorEnabled:
        nextTwoFactorState?.twoFactorEmailEnabled ?? user.twoFactorEmailEnabled,
      stripeSync: stripeResult,
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
