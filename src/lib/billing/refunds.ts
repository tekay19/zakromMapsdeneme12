import Stripe from "stripe";

import { prisma } from "@/lib/prisma";
import { getStripe } from "@/lib/stripe";
import { logAuditEvent } from "@/lib/auth/audit";
import { applyRefundCreditClawback } from "@/lib/billing/refund-clawback";

const USER_BLOCKING_REFUND_REQUEST_STATUSES = ["PENDING", "APPROVED", "PROCESSING", "COMPLETED"] as const;

type PaymentRecordStatusValue =
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELED"
  | "PARTIALLY_REFUNDED"
  | "REFUNDED";

type RefundRecordStatusValue =
  | "PENDING"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELED"
  | "REQUIRES_ACTION";

type ActorContext = {
  actorUserId: string | null;
  actorRole?: string | null;
  requestId?: string | null;
};

type RefundPaymentRecord = {
  id: string;
  userId: string;
  kind: string;
  status: string;
  provider: string;
  currency: string;
  amountCaptured: number;
  amountRefunded: number;
  stripeChargeId: string | null;
  stripePaymentIntentId: string | null;
  stripeCheckoutSessionId: string | null;
  stripeInvoiceId: string | null;
};

function getPaymentRemainingAmount(paymentRecord: RefundPaymentRecord) {
  return Math.max(0, paymentRecord.amountCaptured - paymentRecord.amountRefunded);
}

export function resolvePaymentRecordStatus(args: {
  amountCaptured: number;
  amountRefunded: number;
  fallbackStatus?: PaymentRecordStatusValue | null;
}): PaymentRecordStatusValue {
  if (args.amountRefunded <= 0) {
    return args.fallbackStatus ?? "SUCCEEDED";
  }

  if (args.amountRefunded >= args.amountCaptured) {
    return "REFUNDED";
  }

  return "PARTIALLY_REFUNDED";
}

export function resolveRefundRecordStatusFromStripeStatus(
  status: Stripe.Refund["status"] | null | undefined
): RefundRecordStatusValue {
  switch (status) {
    case "succeeded":
      return "SUCCEEDED";
    case "failed":
      return "FAILED";
    case "canceled":
      return "CANCELED";
    case "requires_action":
      return "REQUIRES_ACTION";
    case "pending":
    default:
      return "PENDING";
  }
}

function resolveRefundRequestStatusFromRefundStatus(status: string) {
  switch (status) {
    case "SUCCEEDED":
      return "COMPLETED";
    case "FAILED":
    case "CANCELED":
      return "FAILED";
    default:
      return "PROCESSING";
  }
}

function resolveRefundProcessingMode(kind: string) {
  return kind === "CREDIT_TOPUP" ? "ADMIN_APPROVAL_REQUIRED" : "AUTO_PROCESS_ELIGIBLE";
}

export async function refreshPaymentRecordRefundState(paymentRecordId: string) {
  const paymentRecord = await prisma.paymentRecord.findUnique({
    where: { id: paymentRecordId },
    select: {
      id: true,
      amountCaptured: true,
      status: true,
      refundRecords: {
        where: {
          status: { in: ["SUCCEEDED"] },
        },
        select: {
          amount: true,
        },
      },
    },
  });

  if (!paymentRecord) {
    return null;
  }

  const amountRefunded = paymentRecord.refundRecords.reduce((sum: number, refundRecord: { amount: number }) => sum + refundRecord.amount, 0);

  const updated = await prisma.paymentRecord.update({
    where: { id: paymentRecordId },
    data: {
      amountRefunded,
      status: resolvePaymentRecordStatus({
        amountCaptured: paymentRecord.amountCaptured,
        amountRefunded,
        fallbackStatus: paymentRecord.status,
      }),
    },
  });

  // Money went back to the customer; the credits it bought go back too.
  await applyRefundCreditClawback(paymentRecordId);

  return updated;
}

export async function upsertPaymentRecordFromCheckoutSession(session: Stripe.Checkout.Session) {
  const userId = session.metadata?.userId;
  if (!userId || !session.id) {
    return null;
  }

  const paymentIntentId =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  const subscriptionId =
    typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
  const kind = session.mode === "subscription" ? "SUBSCRIPTION_CHECKOUT" : "CREDIT_TOPUP";
  const amountCaptured = Number(session.amount_total ?? 0);
  const status = session.payment_status === "paid" ? "SUCCEEDED" : "PENDING";

  return prisma.paymentRecord.upsert({
    where: { stripeCheckoutSessionId: session.id },
    create: {
      userId,
      kind,
      status,
      currency: (session.currency || "usd").toLowerCase(),
      amountCaptured,
      stripeCheckoutSessionId: session.id,
      stripePaymentIntentId: paymentIntentId,
      stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id ?? null,
      stripeSubscriptionId: subscriptionId,
      description:
        kind === "CREDIT_TOPUP"
          ? `Stripe top-up checkout ${session.metadata?.packId || session.id}`
          : `Stripe subscription checkout ${session.metadata?.tier || session.id}`,
      metadata: {
        mode: session.mode,
        paymentStatus: session.payment_status,
        metadata: session.metadata || {},
      },
      completedAt: status === "SUCCEEDED" ? new Date() : null,
    },
    update: {
      userId,
      kind,
      status,
      currency: (session.currency || "usd").toLowerCase(),
      amountCaptured,
      stripePaymentIntentId: paymentIntentId,
      stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id ?? null,
      stripeSubscriptionId: subscriptionId,
      metadata: {
        mode: session.mode,
        paymentStatus: session.payment_status,
        metadata: session.metadata || {},
      },
      completedAt: status === "SUCCEEDED" ? new Date() : null,
    },
  });
}

export async function upsertPaymentRecordFromInvoice(invoice: Stripe.Invoice | any) {
  const subscriptionId =
    typeof invoice.subscription === "string" ? invoice.subscription : invoice.subscription?.id ?? null;
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? null;

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        subscriptionId ? { stripeSubscriptionId: subscriptionId } : undefined,
        customerId ? { stripeCustomerId: customerId } : undefined,
      ].filter(Boolean) as any,
    },
    select: {
      id: true,
    },
  });

  if (!user || !invoice.id) {
    return null;
  }

  const paymentIntentId =
    typeof invoice.payment_intent === "string"
      ? invoice.payment_intent
      : invoice.payment_intent?.id ?? null;
  const chargeId = typeof invoice.charge === "string" ? invoice.charge : invoice.charge?.id ?? null;
  const status = invoice.status === "paid" || Number(invoice.amount_paid ?? 0) > 0 ? "SUCCEEDED" : "PENDING";

  return prisma.paymentRecord.upsert({
    where: { stripeInvoiceId: invoice.id },
    create: {
      userId: user.id,
      kind: "SUBSCRIPTION_RENEWAL",
      status,
      currency: String(invoice.currency || "usd").toLowerCase(),
      amountCaptured: Number(invoice.amount_paid ?? invoice.amount_due ?? 0),
      stripeInvoiceId: invoice.id,
      stripePaymentIntentId: paymentIntentId,
      stripeChargeId: chargeId,
      stripeSubscriptionId: subscriptionId,
      stripeCustomerId: customerId,
      description: `Stripe invoice ${invoice.id}`,
      metadata: {
        billingReason: invoice.billing_reason ?? null,
        status: invoice.status ?? null,
      },
      completedAt: status === "SUCCEEDED" ? new Date() : null,
    },
    update: {
      status,
      currency: String(invoice.currency || "usd").toLowerCase(),
      amountCaptured: Number(invoice.amount_paid ?? invoice.amount_due ?? 0),
      stripePaymentIntentId: paymentIntentId,
      stripeChargeId: chargeId,
      stripeSubscriptionId: subscriptionId,
      stripeCustomerId: customerId,
      metadata: {
        billingReason: invoice.billing_reason ?? null,
        status: invoice.status ?? null,
      },
      completedAt: status === "SUCCEEDED" ? new Date() : null,
    },
  });
}

async function resolvePaymentRecordForRefundSource(refund: Stripe.Refund) {
  const refundRecordId = refund.metadata?.refundRecordId || null;

  if (refundRecordId) {
    const existingRefundRecord = await prisma.refundRecord.findUnique({
      where: { id: refundRecordId },
      select: { paymentRecordId: true },
    });

    if (existingRefundRecord?.paymentRecordId) {
      return prisma.paymentRecord.findUnique({
        where: { id: existingRefundRecord.paymentRecordId },
      });
    }
  }

  const chargeId = typeof refund.charge === "string" ? refund.charge : refund.charge?.id ?? null;
  const paymentIntentId =
    typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id ?? null;

  return prisma.paymentRecord.findFirst({
    where: {
      OR: [
        chargeId ? { stripeChargeId: chargeId } : undefined,
        paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : undefined,
      ].filter(Boolean) as any,
    },
  });
}

export async function syncRefundRecordFromStripeRefund(
  refund: Stripe.Refund,
  options: { requestId?: string | null; paymentRecordId?: string | null } = {}
) {
  const paymentRecord =
    (options.paymentRecordId
      ? await prisma.paymentRecord.findUnique({ where: { id: options.paymentRecordId } })
      : null) ?? (await resolvePaymentRecordForRefundSource(refund));

  if (!paymentRecord) {
    return null;
  }

  const refundStatus = resolveRefundRecordStatusFromStripeStatus(refund.status);
  const paymentIntentId =
    typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id ?? null;
  const chargeId = typeof refund.charge === "string" ? refund.charge : refund.charge?.id ?? null;
  const refundRecordId = refund.metadata?.refundRecordId || null;
  const existingRefundRecord =
    (refundRecordId
      ? await prisma.refundRecord.findUnique({ where: { id: refundRecordId } })
      : null) ??
    (await prisma.refundRecord.findFirst({
      where: {
        OR: [
          { stripeRefundId: refund.id },
          refundRecordId ? { id: refundRecordId } : undefined,
        ].filter(Boolean) as any,
      },
    }));

  const upserted = existingRefundRecord
    ? await prisma.refundRecord.update({
      where: { id: existingRefundRecord.id },
      data: {
        status: refundStatus,
        providerStatus: refund.status ?? "pending",
        stripeRefundId: refund.id,
        stripePaymentIntentId: paymentIntentId,
        stripeChargeId: chargeId,
        currency: String(refund.currency || paymentRecord.currency || "usd").toLowerCase(),
        amount: Number(refund.amount ?? existingRefundRecord.amount),
        reason: refund.reason ?? existingRefundRecord.reason,
        lastError: refund.failure_reason ?? null,
        webhookSyncedAt: new Date(),
        completedAt: refundStatus === "SUCCEEDED" ? new Date() : existingRefundRecord.completedAt,
        metadata: {
          ...(existingRefundRecord.metadata as Record<string, unknown> | null),
          source: "stripe_webhook",
        },
      },
    })
    : await prisma.refundRecord.create({
      data: {
        paymentRecordId: paymentRecord.id,
        provider: "stripe",
        status: refundStatus,
        providerStatus: refund.status ?? "pending",
        amount: Number(refund.amount ?? 0),
        currency: String(refund.currency || paymentRecord.currency || "usd").toLowerCase(),
        reason: refund.reason ?? null,
        idempotencyKey: `stripe-webhook:${refund.id}`,
        stripeRefundId: refund.id,
        stripePaymentIntentId: paymentIntentId,
        stripeChargeId: chargeId,
        requestId: options.requestId ?? null,
        lastError: refund.failure_reason ?? null,
        webhookSyncedAt: new Date(),
        completedAt: refundStatus === "SUCCEEDED" ? new Date() : null,
        metadata: {
          source: "stripe_webhook",
        },
      },
    });

  await refreshPaymentRecordRefundState(paymentRecord.id);

  if (upserted.refundRequestId) {
    await prisma.refundRequest.update({
      where: { id: upserted.refundRequestId },
      data: {
        status: resolveRefundRequestStatusFromRefundStatus(refundStatus),
        completedAt: refundStatus === "SUCCEEDED" ? new Date() : null,
      },
    });
  }

  return upserted;
}

export async function syncChargeRefundedEvent(charge: Stripe.Charge, options: { requestId?: string | null } = {}) {
  const chargeId = typeof charge.id === "string" ? charge.id : null;
  const paymentIntentId =
    typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id ?? null;

  const paymentRecord = await prisma.paymentRecord.findFirst({
    where: {
      OR: [
        chargeId ? { stripeChargeId: chargeId } : undefined,
        paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : undefined,
      ].filter(Boolean) as any,
    },
  });

  if (!paymentRecord) {
    return null;
  }

  const refunds = charge.refunds?.data ?? [];
  for (const refund of refunds) {
    await syncRefundRecordFromStripeRefund(refund, {
      requestId: options.requestId,
      paymentRecordId: paymentRecord.id,
    });
  }

  await prisma.paymentRecord.update({
    where: { id: paymentRecord.id },
    data: {
      amountRefunded: Number(charge.amount_refunded ?? 0),
      status: resolvePaymentRecordStatus({
        amountCaptured: paymentRecord.amountCaptured,
        amountRefunded: Number(charge.amount_refunded ?? 0),
        fallbackStatus: paymentRecord.status,
      }),
    },
  });

  // Stripe-side refunds (dashboard, disputes) reach us only through this event.
  await applyRefundCreditClawback(paymentRecord.id, { requestId: options.requestId });

  return paymentRecord.id;
}

export async function listRefundDashboardData(userId: string) {
  const [payments, requests] = await Promise.all([
    prisma.paymentRecord.findMany({
      where: {
        userId,
        status: {
          in: ["SUCCEEDED", "PARTIALLY_REFUNDED"],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.refundRequest.findMany({
      where: { userId },
      include: {
        paymentRecord: true,
        refundRecords: {
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return {
    payments: payments.map((payment) => ({
      ...payment,
      remainingAmount: getPaymentRemainingAmount(payment as RefundPaymentRecord),
      canRequestRefund: getPaymentRemainingAmount(payment as RefundPaymentRecord) > 0,
    })),
    requests,
  };
}

export async function createRefundRequest(args: {
  userId: string;
  paymentRecordId: string;
  reason: string;
  requestId?: string | null;
}) {
  const paymentRecord = await prisma.paymentRecord.findUnique({
    where: { id: args.paymentRecordId },
  });

  if (!paymentRecord || paymentRecord.userId !== args.userId) {
    throw new Error("Iade talebi icin uygun odeme bulunamadi.");
  }

  const remainingAmount = getPaymentRemainingAmount(paymentRecord as RefundPaymentRecord);
  if (remainingAmount <= 0) {
    throw new Error("Bu odeme icin iade edilebilir tutar kalmadi.");
  }

  const existingOpenRequest = await prisma.refundRequest.findFirst({
    where: {
      userId: args.userId,
      paymentRecordId: args.paymentRecordId,
      status: {
        in: [...USER_BLOCKING_REFUND_REQUEST_STATUSES],
      },
    },
  });

  if (existingOpenRequest) {
    throw new Error("Bu odeme icin zaten aktif bir iade talebi var.");
  }

  const request = await prisma.refundRequest.create({
    data: {
      userId: args.userId,
      paymentRecordId: args.paymentRecordId,
      processingMode: resolveRefundProcessingMode(paymentRecord.kind),
      status: "PENDING",
      requestedAmount: remainingAmount,
      reason: args.reason.trim(),
      metadata: {
        requestedVia: "dashboard",
      },
    },
    include: {
      paymentRecord: true,
      refundRecords: true,
    },
  });

  await logAuditEvent({
    actorUserId: args.userId,
    action: "REFUND_REQUEST_CREATED",
    targetType: "payment_record",
    targetId: paymentRecord.id,
    requestId: args.requestId,
    metadata: {
      refundRequestId: request.id,
      paymentRecordId: paymentRecord.id,
      requestedAmount: remainingAmount,
      reason: args.reason.trim(),
      processingMode: request.processingMode,
    },
    result: "success",
  });

  return request;
}

export async function approveRefundRequest(args: {
  refundRequestId: string;
  actorUserId: string;
  actorRole?: string | null;
  note?: string | null;
  requestId?: string | null;
}) {
  const refundRequest = await prisma.refundRequest.findUnique({
    where: { id: args.refundRequestId },
    include: {
      paymentRecord: true,
    },
  });

  if (!refundRequest) {
    throw new Error("Iade talebi bulunamadi.");
  }

  if (refundRequest.status !== "PENDING") {
    throw new Error("Yalnizca bekleyen talepler onaylanabilir.");
  }

  const approved = await prisma.refundRequest.update({
    where: { id: refundRequest.id },
    data: {
      status: "APPROVED",
      reviewedByUserId: args.actorUserId,
      reviewedAt: new Date(),
      adminDecisionNote: args.note?.trim() || null,
    },
    include: {
      paymentRecord: true,
      refundRecords: true,
    },
  });

  await logAuditEvent({
    actorUserId: args.actorUserId,
    actorRole: (args.actorRole as any) ?? null,
    action: "ADMIN_REFUND_REQUEST_APPROVE",
    targetType: "refund_request",
    targetId: approved.id,
    requestId: args.requestId,
    metadata: {
      paymentRecordId: approved.paymentRecordId,
      requestedAmount: approved.requestedAmount,
      processingMode: approved.processingMode,
      note: args.note?.trim() || null,
    },
    result: "success",
  });

  if (approved.processingMode === "AUTO_PROCESS_ELIGIBLE") {
    return createStripeRefundRecord({
      actorUserId: args.actorUserId,
      actorRole: args.actorRole,
      refundRequestId: approved.id,
      reason: args.note?.trim() || approved.reason,
      requestId: args.requestId,
      idempotencyKey: `refund-request:${approved.id}`,
    });
  }

  return approved;
}

export async function rejectRefundRequest(args: {
  refundRequestId: string;
  actorUserId: string;
  actorRole?: string | null;
  note: string;
  requestId?: string | null;
}) {
  const refundRequest = await prisma.refundRequest.findUnique({
    where: { id: args.refundRequestId },
    include: {
      paymentRecord: true,
    },
  });

  if (!refundRequest) {
    throw new Error("Iade talebi bulunamadi.");
  }

  if (refundRequest.status !== "PENDING" && refundRequest.status !== "APPROVED") {
    throw new Error("Bu talep mevcut durumunda reddedilemez.");
  }

  const rejected = await prisma.refundRequest.update({
    where: { id: refundRequest.id },
    data: {
      status: "REJECTED",
      reviewedByUserId: args.actorUserId,
      reviewedAt: new Date(),
      adminDecisionNote: args.note.trim(),
    },
    include: {
      paymentRecord: true,
      refundRecords: true,
    },
  });

  await logAuditEvent({
    actorUserId: args.actorUserId,
    actorRole: (args.actorRole as any) ?? null,
    action: "ADMIN_REFUND_REQUEST_REJECT",
    targetType: "refund_request",
    targetId: rejected.id,
    requestId: args.requestId,
    metadata: {
      paymentRecordId: rejected.paymentRecordId,
      requestedAmount: rejected.requestedAmount,
      note: args.note.trim(),
    },
    result: "success",
  });

  return rejected;
}

export async function createStripeRefundRecord(args: {
  actorUserId: string | null;
  actorRole?: string | null;
  paymentRecordId?: string | null;
  refundRequestId?: string | null;
  amount?: number | null;
  reason?: string | null;
  requestId?: string | null;
  idempotencyKey: string;
}) {
  const existingByIdempotency = await prisma.refundRecord.findUnique({
    where: { idempotencyKey: args.idempotencyKey },
    include: {
      paymentRecord: true,
      refundRequest: true,
    },
  });

  if (existingByIdempotency) {
    return existingByIdempotency;
  }

  const refundRequest = args.refundRequestId
    ? await prisma.refundRequest.findUnique({
      where: { id: args.refundRequestId },
      include: {
        paymentRecord: true,
      },
    })
    : null;

  const paymentRecord =
    refundRequest?.paymentRecord ??
    (args.paymentRecordId
      ? await prisma.paymentRecord.findUnique({ where: { id: args.paymentRecordId } })
      : null);

  if (!paymentRecord) {
    throw new Error("Iade icin uygun odeme bulunamadi.");
  }

  if (paymentRecord.provider !== "stripe") {
    throw new Error("Yalnizca Stripe odemeleri iade edilebilir.");
  }

  const remainingAmount = getPaymentRemainingAmount(paymentRecord as RefundPaymentRecord);
  const refundAmount = Math.min(args.amount ?? refundRequest?.requestedAmount ?? remainingAmount, remainingAmount);

  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    throw new Error("Iade tutari gecersiz.");
  }

  if (remainingAmount <= 0) {
    throw new Error("Bu odeme icin iade edilebilir bakiye kalmadi.");
  }

  const stripeChargeId = paymentRecord.stripeChargeId || null;
  const stripePaymentIntentId = paymentRecord.stripePaymentIntentId || null;
  if (!stripeChargeId && !stripePaymentIntentId) {
    throw new Error("Stripe odeme referansi eksik.");
  }

  const existingRequestRefund =
    refundRequest &&
    (await prisma.refundRecord.findFirst({
      where: {
        refundRequestId: refundRequest.id,
        status: {
          in: ["PENDING", "SUCCEEDED", "REQUIRES_ACTION"],
        },
      },
      include: {
        paymentRecord: true,
        refundRequest: true,
      },
    }));

  if (existingRequestRefund) {
    return existingRequestRefund;
  }

  const draft = await prisma.refundRecord.create({
    data: {
      paymentRecordId: paymentRecord.id,
      refundRequestId: refundRequest?.id ?? null,
      actorUserId: args.actorUserId,
      provider: "stripe",
      status: "PENDING",
      providerStatus: "pending",
      amount: refundAmount,
      currency: paymentRecord.currency,
      reason: args.reason?.trim() || refundRequest?.reason || null,
      idempotencyKey: args.idempotencyKey,
      stripePaymentIntentId,
      stripeChargeId,
      requestId: args.requestId ?? null,
      metadata: {
        createdVia: refundRequest ? "approved_request" : "admin_manual",
      },
    },
    include: {
      paymentRecord: true,
      refundRequest: true,
    },
  });

  if (refundRequest) {
    await prisma.refundRequest.update({
      where: { id: refundRequest.id },
      data: {
        status: "PROCESSING",
      },
    });
  }

  const stripe = getStripe();

  try {
    const stripeRefund = await stripe.refunds.create(
      {
        ...(stripePaymentIntentId ? { payment_intent: stripePaymentIntentId } : {}),
        ...(stripeChargeId ? { charge: stripeChargeId } : {}),
        amount: refundAmount,
        metadata: {
          refundRecordId: draft.id,
          refundRequestId: refundRequest?.id ?? "",
          paymentRecordId: paymentRecord.id,
          actorUserId: args.actorUserId ?? "",
        },
        reason: "requested_by_customer",
      },
      {
        idempotencyKey: args.idempotencyKey,
      }
    );

    const refundStatus = resolveRefundRecordStatusFromStripeStatus(stripeRefund.status);
    const updated = await prisma.refundRecord.update({
      where: { id: draft.id },
      data: {
        status: refundStatus,
        providerStatus: stripeRefund.status ?? "pending",
        stripeRefundId: stripeRefund.id,
        lastError: stripeRefund.failure_reason ?? null,
        completedAt: refundStatus === "SUCCEEDED" ? new Date() : null,
      },
      include: {
        paymentRecord: true,
        refundRequest: true,
      },
    });

    await refreshPaymentRecordRefundState(paymentRecord.id);

    if (refundRequest) {
      await prisma.refundRequest.update({
        where: { id: refundRequest.id },
        data: {
          status: resolveRefundRequestStatusFromRefundStatus(refundStatus),
          completedAt: refundStatus === "SUCCEEDED" ? new Date() : null,
        },
      });
    }

    await logAuditEvent({
      actorUserId: args.actorUserId,
      actorRole: (args.actorRole as any) ?? null,
      action: "ADMIN_REFUND_CREATE",
      targetType: "payment_record",
      targetId: paymentRecord.id,
      requestId: args.requestId,
      metadata: {
        refundRecordId: updated.id,
        refundRequestId: refundRequest?.id ?? null,
        amount: refundAmount,
        stripeRefundId: stripeRefund.id,
        providerStatus: stripeRefund.status ?? "pending",
        reason: updated.reason,
      },
      result: refundStatus === "FAILED" ? "failure" : "success",
    });

    return updated;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Stripe refund create failed";

    await prisma.refundRecord.update({
      where: { id: draft.id },
      data: {
        status: "FAILED",
        providerStatus: "failed",
        lastError: message,
      },
    });

    if (refundRequest) {
      await prisma.refundRequest.update({
        where: { id: refundRequest.id },
        data: {
          status: "FAILED",
        },
      });
    }

    await logAuditEvent({
      actorUserId: args.actorUserId,
      actorRole: (args.actorRole as any) ?? null,
      action: "ADMIN_REFUND_CREATE",
      targetType: "payment_record",
      targetId: paymentRecord.id,
      requestId: args.requestId,
      metadata: {
        refundRecordId: draft.id,
        refundRequestId: refundRequest?.id ?? null,
        amount: refundAmount,
        reason: draft.reason,
        error: message,
      },
      result: "failure",
    });

    throw error;
  }
}
