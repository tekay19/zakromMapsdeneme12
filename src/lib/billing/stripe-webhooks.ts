import Stripe from "stripe";

import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { PLANS, type SubscriptionTier, resolveSubscriptionTier } from "@/lib/plans";
import { applyPlanCreditFloor, lockUserCredits } from "@/lib/billing/credit-balance";
import {
  syncChargeRefundedEvent,
  syncRefundRecordFromStripeRefund,
  upsertPaymentRecordFromCheckoutSession,
  upsertPaymentRecordFromInvoice,
} from "@/lib/billing/refunds";
import { logAuditEvent } from "@/lib/auth/audit";

function tierFromPriceId(priceId?: string | null): SubscriptionTier | null {
  if (!priceId) return null;
  if (process.env.STRIPE_STARTER_PRICE_ID && priceId === process.env.STRIPE_STARTER_PRICE_ID) return "STARTER";
  if (process.env.STRIPE_PRO_PRICE_ID && priceId === process.env.STRIPE_PRO_PRICE_ID) return "PRO";
  if (process.env.STRIPE_BUSINESS_PRICE_ID && priceId === process.env.STRIPE_BUSINESS_PRICE_ID) return "BUSINESS";
  return null;
}

function isPrismaUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2002";
}

function toWebhookErrorMessage(error: unknown) {
  return String((error as Error | null)?.message || "Webhook processing failed").slice(0, 1000);
}

function getSubscriptionPeriodData(subscription: any) {
  const recurring = subscription?.items?.data?.[0]?.price?.recurring;

  return {
    currentPeriodStart:
      typeof subscription?.current_period_start === "number"
        ? new Date(subscription.current_period_start * 1000).toISOString()
        : null,
    currentPeriodEnd:
      typeof subscription?.current_period_end === "number"
        ? new Date(subscription.current_period_end * 1000).toISOString()
        : null,
    billingInterval: typeof recurring?.interval === "string" ? recurring.interval : null,
    billingIntervalCount:
      typeof recurring?.interval_count === "number" ? recurring.interval_count : null,
  };
}

async function processCheckoutCompleted(event: Stripe.Event, stripe: Stripe) {
  const session = event.data.object as Stripe.Checkout.Session;
  const userId = session.metadata?.userId;
  if (!userId) return;

  await upsertPaymentRecordFromCheckoutSession(session);

  if (session.mode === "subscription") {
    const subId = typeof session.subscription === "string" ? session.subscription : null;
    if (!subId) return;

    const sub = (await stripe.subscriptions.retrieve(subId)) as any;
    const priceId = sub?.items?.data?.[0]?.price?.id as string | undefined;
    const tierFromMeta = session.metadata?.tier as SubscriptionTier | undefined;
    const resolvedTier = tierFromMeta || tierFromPriceId(priceId) || "FREE";
    const periodData = getSubscriptionPeriodData(sub);
    const planCredits = PLANS[resolvedTier]?.credits ?? PLANS.FREE.credits;

    const alreadyApplied = await prisma.creditTransaction.findFirst({
      where: {
        userId,
        type: "SUBSCRIPTION_RENEWAL",
        metadata: {
          path: ["stripeCheckoutSessionId"],
          equals: session.id,
        },
      },
      select: { id: true },
    });

    // Read the balance under a row lock so a concurrent topup cannot be overwritten by the floor.
    const { currentCredits, nextCredits, grantedCredits } = await prisma.$transaction(async (tx: any) => {
      const floor = applyPlanCreditFloor(await lockUserCredits(tx, userId), planCredits);

      await tx.user.update({
        where: { id: userId },
        data: {
          subscriptionTier: resolvedTier,
          stripeSubscriptionId: sub.id,
          stripeCustomerId: sub.customer as string,
          stripePriceId: priceId || null,
          stripeCurrentPeriodEnd: new Date(sub.current_period_end * 1000),
          credits: floor.nextCredits,
        },
      });

      const { currentCredits, nextCredits, grantedCredits } = floor;
      if (!alreadyApplied) {
        await tx.creditTransaction.create({
          data: {
            userId,
            amount: grantedCredits,
            type: "SUBSCRIPTION_RENEWAL",
            description: `Abonelik aktivasyonu: ${PLANS[resolvedTier]?.name || resolvedTier} (+${grantedCredits} kredi)`,
            metadata: {
              source: "checkout_session_completed",
              stripeCheckoutSessionId: session.id,
              stripeSubscriptionId: sub.id,
              stripeCustomerId: sub.customer as string,
              stripePriceId: priceId || null,
              tier: resolvedTier,
              previousCredits: currentCredits,
              nextCredits,
              grantedCredits,
              planCredits,
              ...periodData,
            },
          },
        });
      }

      return floor;
    });

    if (!alreadyApplied) {
      await logAuditEvent({
        actorUserId: userId,
        action: "BILLING_SUBSCRIPTION_ACTIVATED",
        targetType: "user",
        targetId: userId,
        metadata: {
          source: "checkout_session_completed",
          tier: resolvedTier,
          previousCredits: currentCredits,
          nextCredits,
          grantedCredits,
          stripeCheckoutSessionId: session.id,
          stripeSubscriptionId: sub.id,
          ...periodData,
        },
      });
    }
    return;
  }

  if (session.mode !== "payment") return;

  const kind = session.metadata?.kind;
  if (kind !== "CREDIT_TOPUP") return;

  const credits = Number(session.metadata?.credits || 0);
  if (!Number.isFinite(credits) || credits <= 0) return;

  const alreadyApplied = await prisma.creditTransaction.findFirst({
    where: {
      userId,
      type: "PURCHASE",
      metadata: {
        path: ["stripeSessionId"],
        equals: session.id,
      },
    },
    select: { id: true },
  });
  if (alreadyApplied) return;

  await prisma.$transaction(async (tx: any) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        credits: { increment: credits },
        stripeCustomerId: session.customer ? String(session.customer) : undefined,
      },
    });

    await tx.creditTransaction.create({
      data: {
        userId,
        amount: credits,
        type: "PURCHASE",
        description: `Kredi yukleme (+${credits})`,
        metadata: {
          kind,
          credits,
          packId: session.metadata?.packId || null,
          stripeSessionId: session.id,
          stripeCustomerId: session.customer ? String(session.customer) : null,
        },
      },
    });
  });

  await logAuditEvent({
    actorUserId: userId,
    action: "BILLING_CREDIT_TOPUP_COMPLETED",
    targetType: "user",
    targetId: userId,
    metadata: {
      credits,
      packId: session.metadata?.packId || null,
      stripeSessionId: session.id,
      stripeCustomerId: session.customer ? String(session.customer) : null,
    },
  });
}

async function processInvoicePaymentSucceeded(
  event: Stripe.Event,
  stripe: Stripe,
  options: { requestId?: string | null } = {}
) {
  const invoice = event.data.object as any;
  const invoiceId = invoice?.id as string | undefined;
  const subId = invoice?.subscription as string | undefined;
  if (!invoiceId || !subId) return;

  await upsertPaymentRecordFromInvoice(invoice);

  const sub = (await stripe.subscriptions.retrieve(subId)) as any;
  const user = await prisma.user.findFirst({
    where: { stripeSubscriptionId: sub.id },
    select: { id: true, subscriptionTier: true },
  });
  if (!user) return;

  const tier = resolveSubscriptionTier(user.subscriptionTier);
  const plan = PLANS[tier] || PLANS.FREE;
  const refill = plan.credits;
  const periodData = getSubscriptionPeriodData(sub);

  const alreadyApplied = await prisma.creditTransaction.findFirst({
    where: {
      userId: user.id,
      type: "SUBSCRIPTION_RENEWAL",
      metadata: {
        path: ["stripeInvoiceId"],
        equals: invoiceId,
      },
    },
    select: { id: true },
  });
  if (alreadyApplied) return;

  const { currentCredits, nextCredits, grantedCredits } = await prisma.$transaction(async (tx: any) => {
    const floor = applyPlanCreditFloor(await lockUserCredits(tx, user.id), refill);
    const { currentCredits, nextCredits, grantedCredits } = floor;

    await tx.user.update({
      where: { id: user.id },
      data: {
        stripeCurrentPeriodEnd: new Date(sub.current_period_end * 1000),
        credits: nextCredits,
      },
    });

    await tx.creditTransaction.create({
      data: {
        userId: user.id,
        amount: grantedCredits,
        type: "SUBSCRIPTION_RENEWAL",
        description: `Abonelik kredi yenilemesi (+${refill})`,
        metadata: {
          source: "invoice_payment_succeeded",
          stripeInvoiceId: invoiceId,
          stripeSubscriptionId: sub.id,
          tier,
          refill,
          previousCredits: currentCredits,
          nextCredits,
          grantedCredits,
          planCredits: refill,
          ...periodData,
        },
      },
    });

    return floor;
  });

  await logAuditEvent({
    actorUserId: user.id,
    action: "BILLING_SUBSCRIPTION_RENEWED",
    targetType: "user",
    targetId: user.id,
    requestId: options.requestId ?? null,
    metadata: {
      source: "invoice_payment_succeeded",
      stripeInvoiceId: invoiceId,
      stripeSubscriptionId: sub.id,
      tier,
      previousCredits: currentCredits,
      nextCredits,
      grantedCredits,
      planCredits: refill,
      ...periodData,
    },
  });
}

async function processSubscriptionUpdated(event: Stripe.Event) {
  const sub = event.data.object as any;
  const subId = sub?.id as string | undefined;
  if (!subId) return;

  const priceId = sub?.items?.data?.[0]?.price?.id as string | undefined;
  const nextTier = tierFromPriceId(priceId);

  await prisma.user.updateMany({
    where: { stripeSubscriptionId: subId },
    data: {
      stripeCurrentPeriodEnd: new Date(sub.current_period_end * 1000),
      stripePriceId: priceId || null,
      ...(nextTier ? { subscriptionTier: nextTier } : {}),
    },
  });
}

async function processSubscriptionDeleted(event: Stripe.Event) {
  const sub = event.data.object as any;
  const subId = sub?.id as string | undefined;
  if (!subId) return;

  await prisma.user.updateMany({
    where: { stripeSubscriptionId: subId },
    data: {
      subscriptionTier: "FREE",
      stripeSubscriptionId: null,
      stripePriceId: null,
      stripeCurrentPeriodEnd: null,
    },
  });
}

async function processChargeRefunded(event: Stripe.Event, stripe: Stripe, options: { requestId?: string | null }) {
  const rawCharge = event.data.object as Stripe.Charge;
  const charge =
    rawCharge.refunds?.data?.length || !rawCharge.id
      ? rawCharge
      : await stripe.charges.retrieve(rawCharge.id, {
        expand: ["refunds.data"],
      });

  await syncChargeRefundedEvent(charge, { requestId: options.requestId });
}

async function processRefundUpdated(event: Stripe.Event, options: { requestId?: string | null }) {
  const refund = event.data.object as Stripe.Refund;
  await syncRefundRecordFromStripeRefund(refund, { requestId: options.requestId });
}

export async function processStripeEvent(
  event: Stripe.Event,
  options: { requestId?: string | null } = {}
) {
  const stripe = getStripe();

  switch (event.type) {
    case "checkout.session.completed":
      await processCheckoutCompleted(event, stripe);
      return;
    case "invoice.payment_succeeded":
      await processInvoicePaymentSucceeded(event, stripe, options);
      return;
    case "customer.subscription.updated":
      await processSubscriptionUpdated(event);
      return;
    case "customer.subscription.deleted":
      await processSubscriptionDeleted(event);
      return;
    case "charge.refunded":
      await processChargeRefunded(event, stripe, options);
      return;
    case "refund.updated":
      await processRefundUpdated(event, options);
      return;
    default:
      return;
  }
}

export async function persistIncomingStripeWebhookEvent(event: Stripe.Event) {
  try {
    const created = await prisma.stripeWebhookEvent.create({
      data: {
        eventId: event.id,
        type: event.type,
        livemode: Boolean(event.livemode),
        payload: event as any,
      },
    });

    return {
      duplicate: false,
      event: created,
    };
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return {
        duplicate: true,
        event: null,
      };
    }

    throw error;
  }
}

export async function finalizeStripeWebhookSuccess(eventId: string) {
  await prisma.stripeWebhookEvent.update({
    where: { eventId },
    data: {
      processedAt: new Date(),
      lastError: null,
    },
  });
}

export async function finalizeStripeWebhookFailure(eventId: string, error: unknown) {
  await prisma.stripeWebhookEvent.updateMany({
    where: { eventId },
    data: {
      lastError: toWebhookErrorMessage(error),
    },
  });
}

export async function replayStoredStripeWebhookEvent(args: {
  webhookEventId: string;
  actorUserId: string;
  actorRole?: string | null;
  requestId?: string | null;
}) {
  const webhookEvent = await prisma.stripeWebhookEvent.findUnique({
    where: { id: args.webhookEventId },
  });

  if (!webhookEvent) {
    throw new Error("Webhook bulunamadi.");
  }

  const replayAttempt = await prisma.webhookReplayAttempt.create({
    data: {
      webhookEventId: webhookEvent.id,
      actorUserId: args.actorUserId,
      requestId: args.requestId ?? null,
      status: "PENDING",
    },
  });

  try {
    await processStripeEvent(webhookEvent.payload as unknown as Stripe.Event, { requestId: args.requestId });
    await prisma.$transaction([
      prisma.stripeWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: {
          processedAt: new Date(),
          lastError: null,
        },
      }),
      prisma.webhookReplayAttempt.update({
        where: { id: replayAttempt.id },
        data: {
          status: "SUCCEEDED",
          completedAt: new Date(),
          error: null,
        },
      }),
    ]);

    await logAuditEvent({
      actorUserId: args.actorUserId,
      actorRole: (args.actorRole as any) ?? null,
      action: "ADMIN_WEBHOOK_REPLAY",
      targetType: "stripe_webhook_event",
      targetId: webhookEvent.id,
      requestId: args.requestId,
      metadata: {
        eventId: webhookEvent.eventId,
        replayAttemptId: replayAttempt.id,
        type: webhookEvent.type,
      },
      result: "success",
    });

    return {
      webhookEvent,
      replayAttemptId: replayAttempt.id,
      status: "SUCCEEDED",
    };
  } catch (error) {
    const message = toWebhookErrorMessage(error);

    await prisma.$transaction([
      prisma.stripeWebhookEvent.updateMany({
        where: { id: webhookEvent.id },
        data: {
          lastError: message,
        },
      }),
      prisma.webhookReplayAttempt.update({
        where: { id: replayAttempt.id },
        data: {
          status: "FAILED",
          completedAt: new Date(),
          error: message,
        },
      }),
    ]);

    await logAuditEvent({
      actorUserId: args.actorUserId,
      actorRole: (args.actorRole as any) ?? null,
      action: "ADMIN_WEBHOOK_REPLAY",
      targetType: "stripe_webhook_event",
      targetId: webhookEvent.id,
      requestId: args.requestId,
      metadata: {
        eventId: webhookEvent.eventId,
        replayAttemptId: replayAttempt.id,
        type: webhookEvent.type,
        error: message,
      },
      result: "failure",
    });

    throw error;
  }
}
