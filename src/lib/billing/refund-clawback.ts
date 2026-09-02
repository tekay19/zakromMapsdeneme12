import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";
import { lockUserCredits } from "@/lib/billing/credit-balance";

export const REFUND_CLAWBACK_TRANSACTION_TYPE = "REFUND_CLAWBACK";

export type RefundClawbackResult = {
  paymentRecordId: string;
  userId: string;
  grantedCredits: number;
  targetClawback: number;
  clawedBack: number;
  shortfall: number;
  tierReset: boolean;
};

type ClawbackPaymentRecord = {
  id: string;
  userId: string;
  kind: string;
  amountCaptured: number;
  amountRefunded: number;
  stripeCheckoutSessionId: string | null;
  stripeInvoiceId: string | null;
};

/** Finds the ledger entry that granted credits for this payment. */
async function findGrantTransaction(paymentRecord: ClawbackPaymentRecord) {
  if (paymentRecord.kind === "CREDIT_TOPUP") {
    if (!paymentRecord.stripeCheckoutSessionId) return null;
    return prisma.creditTransaction.findFirst({
      where: {
        userId: paymentRecord.userId,
        type: "PURCHASE",
        metadata: { path: ["stripeSessionId"], equals: paymentRecord.stripeCheckoutSessionId },
      },
      select: { id: true, amount: true },
    });
  }

  const sources = [
    paymentRecord.stripeCheckoutSessionId
      ? { path: ["stripeCheckoutSessionId"], equals: paymentRecord.stripeCheckoutSessionId }
      : null,
    paymentRecord.stripeInvoiceId ? { path: ["stripeInvoiceId"], equals: paymentRecord.stripeInvoiceId } : null,
  ].filter(Boolean) as Array<{ path: string[]; equals: string }>;
  if (sources.length === 0) return null;

  return prisma.creditTransaction.findFirst({
    where: {
      userId: paymentRecord.userId,
      type: "SUBSCRIPTION_RENEWAL",
      OR: sources.map((metadata) => ({ metadata })),
    },
    select: { id: true, amount: true },
  });
}

/**
 * Takes back the credits that were granted for a (partially) refunded payment.
 *
 * - Proportional to the refunded share of the captured amount.
 * - Never drives the balance below zero; the uncollectable remainder is recorded as
 *   `shortfall` on the ledger entry so support can see it.
 * - Idempotent: previous clawbacks for the same payment are subtracted, and the user
 *   row is locked so concurrent webhook deliveries cannot double-collect.
 * - A fully refunded subscription payment also drops the account to the FREE tier.
 */
export async function applyRefundCreditClawback(
  paymentRecordId: string,
  options: { requestId?: string | null } = {}
): Promise<RefundClawbackResult | null> {
  const paymentRecord = (await prisma.paymentRecord.findUnique({
    where: { id: paymentRecordId },
    select: {
      id: true,
      userId: true,
      kind: true,
      amountCaptured: true,
      amountRefunded: true,
      stripeCheckoutSessionId: true,
      stripeInvoiceId: true,
    },
  })) as ClawbackPaymentRecord | null;

  if (!paymentRecord || paymentRecord.amountRefunded <= 0 || paymentRecord.amountCaptured <= 0) {
    return null;
  }

  const grant = await findGrantTransaction(paymentRecord);
  const grantedCredits = Math.max(0, Math.floor(Number(grant?.amount ?? 0)));
  const refundedShare = Math.min(1, paymentRecord.amountRefunded / paymentRecord.amountCaptured);
  const targetClawback = Math.floor(grantedCredits * refundedShare);
  const fullyRefunded = paymentRecord.amountRefunded >= paymentRecord.amountCaptured;
  const isSubscription = paymentRecord.kind !== "CREDIT_TOPUP";
  const tierReset = isSubscription && fullyRefunded;

  if (targetClawback <= 0 && !tierReset) {
    return {
      paymentRecordId: paymentRecord.id,
      userId: paymentRecord.userId,
      grantedCredits,
      targetClawback,
      clawedBack: 0,
      shortfall: 0,
      tierReset: false,
    };
  }

  const result = await prisma.$transaction(async (tx: any) => {
    const currentCredits = await lockUserCredits(tx, paymentRecord.userId);

    const previous = (await tx.creditTransaction.findMany({
      where: {
        userId: paymentRecord.userId,
        type: REFUND_CLAWBACK_TRANSACTION_TYPE,
        metadata: { path: ["paymentRecordId"], equals: paymentRecord.id },
      },
      select: { amount: true },
    })) as Array<{ amount: number }>;
    const alreadyClawedBack = previous.reduce((sum, row) => sum + Math.abs(Number(row.amount) || 0), 0);

    const remaining = Math.max(0, targetClawback - alreadyClawedBack);
    const clawedBack = Math.min(currentCredits, remaining);
    const shortfall = remaining - clawedBack;

    const userData: Record<string, unknown> = {};
    if (clawedBack > 0) userData.credits = currentCredits - clawedBack;
    if (tierReset) {
      Object.assign(userData, {
        subscriptionTier: "FREE",
        stripeSubscriptionId: null,
        stripePriceId: null,
        stripeCurrentPeriodEnd: null,
      });
    }

    if (Object.keys(userData).length > 0) {
      await tx.user.update({ where: { id: paymentRecord.userId }, data: userData });
    }

    if (remaining > 0) {
      await tx.creditTransaction.create({
        data: {
          userId: paymentRecord.userId,
          amount: -clawedBack,
          type: REFUND_CLAWBACK_TRANSACTION_TYPE,
          description: `Iade sonrasi kredi geri alimi (-${clawedBack})`,
          metadata: {
            paymentRecordId: paymentRecord.id,
            paymentKind: paymentRecord.kind,
            grantTransactionId: grant?.id ?? null,
            grantedCredits,
            amountCaptured: paymentRecord.amountCaptured,
            amountRefunded: paymentRecord.amountRefunded,
            targetClawback,
            alreadyClawedBack,
            shortfall,
            tierReset,
          },
        },
      });
    }

    return { clawedBack, shortfall, alreadyClawedBack };
  });

  const summary: RefundClawbackResult = {
    paymentRecordId: paymentRecord.id,
    userId: paymentRecord.userId,
    grantedCredits,
    targetClawback,
    clawedBack: result.clawedBack,
    shortfall: result.shortfall,
    tierReset,
  };

  if (result.clawedBack > 0 || tierReset) {
    await logAuditEvent({
      actorUserId: null,
      action: "BILLING_REFUND_CREDIT_CLAWBACK",
      targetType: "user",
      targetId: paymentRecord.userId,
      requestId: options.requestId ?? null,
      metadata: { ...summary },
    }).catch(() => { });
  }

  return summary;
}
