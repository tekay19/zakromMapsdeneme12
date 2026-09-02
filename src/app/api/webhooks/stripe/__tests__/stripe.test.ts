import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const syncChargeRefundedEventMock = jest.fn();
const syncRefundRecordFromStripeRefundMock = jest.fn();
const upsertPaymentRecordFromCheckoutSessionMock = jest.fn();
const upsertPaymentRecordFromInvoiceMock = jest.fn();
const logAuditEventMock = jest.fn();

const stripeMock = {
  charges: {
    retrieve: jest.fn(),
  },
  subscriptions: {
    retrieve: jest.fn(),
  },
};

const prismaMock = {
  stripeWebhookEvent: {
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  webhookReplayAttempt: {
    create: jest.fn(),
    update: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    findFirst: jest.fn(),
  },
  creditTransaction: {
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  $transaction: jest.fn(async (ops: any) => Promise.all(ops)),
};

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

jest.mock("@/lib/stripe", () => ({
  getStripe: jest.fn(() => stripeMock),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

jest.mock("@/lib/billing/refunds", () => ({
  syncChargeRefundedEvent: (...args: any[]) => syncChargeRefundedEventMock(...args),
  syncRefundRecordFromStripeRefund: (...args: any[]) => syncRefundRecordFromStripeRefundMock(...args),
  upsertPaymentRecordFromCheckoutSession: (...args: any[]) => upsertPaymentRecordFromCheckoutSessionMock(...args),
  upsertPaymentRecordFromInvoice: (...args: any[]) => upsertPaymentRecordFromInvoiceMock(...args),
}));

import { processStripeEvent, replayStoredStripeWebhookEvent } from "@/lib/billing/stripe-webhooks";

describe("stripe webhook services", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_PRO_PRICE_ID = "price_pro_test";
    prismaMock.$transaction.mockImplementation(async (input: any) => {
      if (typeof input === "function") {
        return input({
          user: prismaMock.user,
          creditTransaction: prismaMock.creditTransaction,
          // Credit floors are computed from the row-locked balance inside the transaction.
          $queryRaw: jest.fn(async () => [{ credits: 0 }]),
        });
      }
      return Promise.all(input);
    });
    (prismaMock.user.findUnique as any).mockResolvedValue({ credits: 0 });
    (prismaMock.user.findFirst as any).mockResolvedValue({ id: "user-1", subscriptionTier: "PRO", credits: 0 });
    (prismaMock.user.update as any).mockResolvedValue({ id: "user-1" });
    (prismaMock.user.updateMany as any).mockResolvedValue({ count: 1 });
    (prismaMock.creditTransaction.findFirst as any).mockResolvedValue(null);
    (prismaMock.creditTransaction.create as any).mockResolvedValue({ id: "txn-1" });
    (prismaMock.stripeWebhookEvent.update as any).mockResolvedValue({ id: "evt-db" });
    (prismaMock.stripeWebhookEvent.updateMany as any).mockResolvedValue({ count: 1 });
    (prismaMock.webhookReplayAttempt.create as any).mockResolvedValue({ id: "replay-1" });
    (prismaMock.webhookReplayAttempt.update as any).mockResolvedValue({ id: "replay-1" });
    (stripeMock.subscriptions.retrieve as any).mockResolvedValue({
      id: "sub_123",
      customer: "cus_123",
      current_period_start: 1_757_408_000,
      current_period_end: 1_760_000_000,
      items: {
        data: [{ price: { id: "price_pro_test", recurring: { interval: "month", interval_count: 1 } } }],
      },
    });
  });

  it("records initial subscription activations as credit transactions with period metadata", async () => {
    await processStripeEvent({
      id: "evt_checkout",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_test_123",
          mode: "subscription",
          subscription: "sub_123",
          metadata: { userId: "user-1", tier: "PRO" },
        },
      },
    } as any);

    expect(prismaMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "user-1",
          amount: 2500,
          type: "SUBSCRIPTION_RENEWAL",
          metadata: expect.objectContaining({
            source: "checkout_session_completed",
            stripeCheckoutSessionId: "cs_test_123",
            tier: "PRO",
            currentPeriodStart: expect.any(String),
            currentPeriodEnd: expect.any(String),
            billingInterval: "month",
            billingIntervalCount: 1,
          }),
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BILLING_SUBSCRIPTION_ACTIVATED",
        targetId: "user-1",
      })
    );
  });

  it("records subscription renewals with period metadata", async () => {
    await processStripeEvent(
      {
        id: "evt_invoice",
        type: "invoice.payment_succeeded",
        livemode: false,
        data: {
          object: {
            id: "in_123",
            subscription: "sub_123",
          },
        },
      } as any,
      { requestId: "req-invoice-1" }
    );

    expect(prismaMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "user-1",
          amount: 2500,
          type: "SUBSCRIPTION_RENEWAL",
          description: "Abonelik kredi yenilemesi (+2500)",
          metadata: expect.objectContaining({
            source: "invoice_payment_succeeded",
            stripeInvoiceId: "in_123",
            billingInterval: "month",
            billingIntervalCount: 1,
            currentPeriodStart: expect.any(String),
            currentPeriodEnd: expect.any(String),
          }),
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BILLING_SUBSCRIPTION_RENEWED",
        requestId: "req-invoice-1",
      })
    );
  });

  it("processes refund.updated via the shared refund sync service", async () => {
    const refund = { id: "re_1", status: "succeeded", data: {} } as any;

    await processStripeEvent(
      {
        id: "evt_refund_updated",
        type: "refund.updated",
        livemode: false,
        data: { object: refund },
      } as any,
      { requestId: "req-1" }
    );

    expect(syncRefundRecordFromStripeRefundMock).toHaveBeenCalledWith(refund, { requestId: "req-1" });
  });

  it("records successful webhook replay attempts separately", async () => {
    (prismaMock.stripeWebhookEvent.findUnique as any).mockResolvedValue({
      id: "webhook-db-1",
      eventId: "evt_replay",
      type: "refund.updated",
      payload: {
        id: "evt_replay",
        type: "refund.updated",
        livemode: false,
        data: { object: { id: "re_1", status: "succeeded" } },
      },
    });

    const result = await replayStoredStripeWebhookEvent({
      webhookEventId: "webhook-db-1",
      actorUserId: "admin-1",
      actorRole: "SUPER_ADMIN",
      requestId: "req-2",
    });

    expect(result.status).toBe("SUCCEEDED");
    expect(prismaMock.webhookReplayAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          webhookEventId: "webhook-db-1",
          actorUserId: "admin-1",
        }),
      })
    );
    expect(prismaMock.webhookReplayAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SUCCEEDED",
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_WEBHOOK_REPLAY",
        result: "success",
      })
    );
  });

  it("does not mark failed replays as successful", async () => {
    (prismaMock.stripeWebhookEvent.findUnique as any).mockResolvedValue({
      id: "webhook-db-2",
      eventId: "evt_replay_fail",
      type: "customer.subscription.updated",
      payload: {
        id: "evt_replay_fail",
        type: "customer.subscription.updated",
        livemode: false,
        data: {
          object: {
            id: "sub_2",
            current_period_end: 1_760_000_000,
            items: { data: [{ price: { id: "price_unknown" } }] },
          },
        },
      },
    });
    (prismaMock.user.updateMany as any).mockRejectedValue(new Error("db down"));

    await expect(
      replayStoredStripeWebhookEvent({
        webhookEventId: "webhook-db-2",
        actorUserId: "admin-1",
        actorRole: "SUPER_ADMIN",
        requestId: "req-3",
      })
    ).rejects.toThrow("db down");

    expect(prismaMock.webhookReplayAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "FAILED",
        }),
      })
    );
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_WEBHOOK_REPLAY",
        result: "failure",
      })
    );
  });
});
