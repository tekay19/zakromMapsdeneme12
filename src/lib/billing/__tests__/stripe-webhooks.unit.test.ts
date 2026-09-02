import { beforeEach, describe, expect, it, jest } from "@jest/globals";

let lockedCredits = 0;

const txMock = {
  $queryRaw: jest.fn(async () => [{ credits: lockedCredits }]),
  user: { update: jest.fn(async () => ({})) },
  creditTransaction: { create: jest.fn(async () => ({ id: "tx-1" })) },
};

const prismaMock = {
  user: {
    findUnique: jest.fn(async () => ({ credits: 0 })), // deliberately stale
    findFirst: jest.fn(async () => null),
  },
  creditTransaction: { findFirst: jest.fn(async () => null) },
  $transaction: jest.fn(async (cb: any) => cb(txMock)),
};

jest.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
jest.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    subscriptions: {
      retrieve: async () => ({
        id: "sub_1",
        customer: "cus_1",
        current_period_end: 1_900_000_000,
        items: { data: [{ price: { id: "price_starter", recurring: { interval: "month", interval_count: 1 } } }] },
      }),
    },
  }),
}));
jest.mock("@/lib/billing/refunds", () => ({
  upsertPaymentRecordFromCheckoutSession: jest.fn(async () => undefined),
  upsertPaymentRecordFromInvoice: jest.fn(async () => undefined),
  syncChargeRefundedEvent: jest.fn(async () => undefined),
  syncRefundRecordFromStripeRefund: jest.fn(async () => undefined),
}));
jest.mock("@/lib/auth/audit", () => ({ logAuditEvent: jest.fn(async () => undefined) }));
jest.mock("@/lib/plans", () => ({
  PLANS: {
    FREE: { name: "Free", credits: 50 },
    STARTER: { name: "Starter", credits: 500 },
  },
  resolveSubscriptionTier: (tier: string) => (tier === "STARTER" ? "STARTER" : "FREE"),
}));

import { processStripeEvent } from "../stripe-webhooks";

function checkoutCompletedEvent() {
  return {
    id: "evt_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1",
        mode: "subscription",
        subscription: "sub_1",
        metadata: { userId: "user-1", tier: "STARTER" },
      },
    },
  } as any;
}

describe("stripe webhooks: subscription credit floor (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_STARTER_PRICE_ID = "price_starter";
  });

  it("raises credits to the plan floor from the row-locked balance, never from a stale pre-read", async () => {
    lockedCredits = 1000; // a topup landed between the pre-read (0) and the transaction

    await processStripeEvent(checkoutCompletedEvent());

    expect(txMock.$queryRaw).toHaveBeenCalled();
    expect(txMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-1" },
        data: expect.objectContaining({ subscriptionTier: "STARTER", credits: 1000 }),
      })
    );
    expect(txMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amount: 0, type: "SUBSCRIPTION_RENEWAL" }) })
    );
  });

  it("grants the difference when the locked balance is below the plan floor", async () => {
    lockedCredits = 120;

    await processStripeEvent(checkoutCompletedEvent());

    expect(txMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ credits: 500 }) })
    );
    expect(txMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amount: 380 }) })
    );
  });
});
