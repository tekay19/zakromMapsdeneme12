import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { PLANS } from "@/lib/plans";

const stripeMock = {
  webhooks: {
    constructEvent: jest.fn(),
  },
  subscriptions: {
    retrieve: jest.fn(),
  },
};

jest.mock("@/lib/stripe", () => ({
  getStripe: jest.fn(() => stripeMock),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    stripeWebhookEvent: {
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    user: {
      update: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    creditTransaction: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(async (cb: any) => cb(prisma)),
  };

  return { prisma };
});

import { prisma } from "@/lib/prisma";
import { POST } from "../route";

async function callWebhook() {
  return POST(
    new Request("http://localhost/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": "sig" },
      body: "{}",
    }) as any
  );
}

describe("POST /api/webhooks/stripe", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    process.env.STRIPE_PRO_PRICE_ID = "price_pro_test";
    process.env.STRIPE_STARTER_PRICE_ID = "price_starter_test";
    process.env.STRIPE_BUSINESS_PRICE_ID = "price_business_test";

    (prisma.stripeWebhookEvent.create as any).mockResolvedValue({ id: "db_evt" });
    (prisma.stripeWebhookEvent.update as any).mockResolvedValue({ id: "db_evt" });
    (prisma.stripeWebhookEvent.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.user.update as any).mockResolvedValue({ id: "user-1" });
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (prisma.user.findFirst as any).mockResolvedValue(null);
    (prisma.creditTransaction.findFirst as any).mockResolvedValue(null);
    (prisma.creditTransaction.create as any).mockResolvedValue({ id: "tx-1" });
  });

  it("returns 400 when stripe signature validation fails", async () => {
    (stripeMock.webhooks.constructEvent as any).mockImplementation(() => {
      throw new Error("bad sig");
    });

    const res = await callWebhook();

    expect(res.status).toBe(400);
    await expect(res.text()).resolves.toContain("Webhook Error: bad sig");
  });

  it("does not apply side effects twice when the same event is replayed", async () => {
    const event = {
      id: "evt_duplicate",
      type: "customer.subscription.deleted",
      livemode: false,
      data: { object: { id: "sub_1" } },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);
    (prisma.stripeWebhookEvent.create as any)
      .mockResolvedValueOnce({ id: "db_evt_1" })
      .mockRejectedValueOnce({ code: "P2002" });

    const first = await callWebhook();
    const second = await callWebhook();

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.stripeWebhookEvent.update).toHaveBeenCalledTimes(1);
  });

  it("stores lastError and returns 500 when processing fails", async () => {
    const event = {
      id: "evt_fail",
      type: "customer.subscription.updated",
      livemode: false,
      data: {
        object: {
          id: "sub_2",
          current_period_end: 1_760_000_000,
          items: { data: [{ price: { id: "price_unknown" } }] },
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);
    (prisma.user.updateMany as any).mockRejectedValue(new Error("db down"));

    const res = await callWebhook();

    expect(res.status).toBe(500);
    expect(prisma.stripeWebhookEvent.updateMany).toHaveBeenCalledTimes(1);
    expect((prisma.stripeWebhookEvent.updateMany as any).mock.calls[0][0]).toMatchObject({
      where: { eventId: "evt_fail" },
    });
  });

  it("handles checkout.session.completed for subscription mode", async () => {
    const event = {
      id: "evt_sub_checkout",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          mode: "subscription",
          subscription: "sub_123",
          metadata: { userId: "user-1", tier: "PRO" },
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);
    (stripeMock.subscriptions.retrieve as any).mockResolvedValue({
      id: "sub_123",
      customer: "cus_123",
      current_period_end: 1_760_000_000,
      items: { data: [{ price: { id: "price_pro_test" } }] },
    });

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect((prisma.user.update as any).mock.calls[0][0]).toMatchObject({
      where: { id: "user-1" },
      data: {
        subscriptionTier: "PRO",
        stripeSubscriptionId: "sub_123",
        stripeCustomerId: "cus_123",
        stripePriceId: "price_pro_test",
        credits: PLANS.PRO.credits,
      },
    });
  });

  it("handles checkout.session.completed for topup mode and writes transaction", async () => {
    const event = {
      id: "evt_topup_checkout",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_topup_1",
          mode: "payment",
          customer: "cus_1",
          metadata: {
            userId: "user-1",
            kind: "CREDIT_TOPUP",
            credits: "1000",
            packId: "pack_1000",
          },
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.creditTransaction.create).toHaveBeenCalledTimes(1);
    expect((prisma.creditTransaction.create as any).mock.calls[0][0]).toMatchObject({
      data: {
        userId: "user-1",
        amount: 1000,
        type: "PURCHASE",
      },
    });
  });

  it("does not topup twice when purchase transaction already exists", async () => {
    const event = {
      id: "evt_topup_idempotent",
      type: "checkout.session.completed",
      livemode: false,
      data: {
        object: {
          id: "cs_topup_2",
          mode: "payment",
          customer: "cus_1",
          metadata: {
            userId: "user-1",
            kind: "CREDIT_TOPUP",
            credits: "1000",
          },
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);
    (prisma.creditTransaction.findFirst as any).mockResolvedValue({ id: "existing_tx" });

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
  });

  it("handles invoice.payment_succeeded and applies monthly refill", async () => {
    const event = {
      id: "evt_invoice_success",
      type: "invoice.payment_succeeded",
      livemode: false,
      data: {
        object: {
          id: "in_1",
          subscription: "sub_renewal_1",
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);
    (stripeMock.subscriptions.retrieve as any).mockResolvedValue({
      id: "sub_renewal_1",
      current_period_end: 1_760_000_000,
    });
    (prisma.user.findFirst as any).mockResolvedValue({ id: "user-1", subscriptionTier: "STARTER" });

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect((prisma.user.update as any).mock.calls[0][0]).toMatchObject({
      where: { id: "user-1" },
      data: { credits: PLANS.STARTER.credits },
    });
    expect(prisma.creditTransaction.create).toHaveBeenCalledTimes(1);
    expect((prisma.creditTransaction.create as any).mock.calls[0][0]).toMatchObject({
      data: {
        userId: "user-1",
        amount: PLANS.STARTER.credits,
        type: "SUBSCRIPTION_RENEWAL",
      },
    });
  });

  it("does not apply monthly refill twice when invoice transaction already exists", async () => {
    const event = {
      id: "evt_invoice_idempotent",
      type: "invoice.payment_succeeded",
      livemode: false,
      data: {
        object: {
          id: "in_2",
          subscription: "sub_renewal_2",
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);
    (stripeMock.subscriptions.retrieve as any).mockResolvedValue({
      id: "sub_renewal_2",
      current_period_end: 1_760_000_000,
    });
    (prisma.user.findFirst as any).mockResolvedValue({ id: "user-1", subscriptionTier: "STARTER" });
    (prisma.creditTransaction.findFirst as any).mockResolvedValue({ id: "existing_renewal" });

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
  });

  it("handles customer.subscription.updated and maps tier by price id", async () => {
    const event = {
      id: "evt_sub_updated",
      type: "customer.subscription.updated",
      livemode: false,
      data: {
        object: {
          id: "sub_updated",
          current_period_end: 1_760_000_000,
          items: { data: [{ price: { id: "price_pro_test" } }] },
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
    expect((prisma.user.updateMany as any).mock.calls[0][0]).toMatchObject({
      where: { stripeSubscriptionId: "sub_updated" },
      data: {
        stripePriceId: "price_pro_test",
        subscriptionTier: "PRO",
      },
    });
  });

  it("handles customer.subscription.deleted and downgrades to FREE", async () => {
    const event = {
      id: "evt_sub_deleted",
      type: "customer.subscription.deleted",
      livemode: false,
      data: {
        object: {
          id: "sub_deleted",
        },
      },
    };

    (stripeMock.webhooks.constructEvent as any).mockReturnValue(event);

    const res = await callWebhook();

    expect(res.status).toBe(200);
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
    expect((prisma.user.updateMany as any).mock.calls[0][0]).toMatchObject({
      where: { stripeSubscriptionId: "sub_deleted" },
      data: {
        subscriptionTier: "FREE",
        stripeSubscriptionId: null,
        stripePriceId: null,
        stripeCurrentPeriodEnd: null,
      },
    });
  });
});
