import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { applyPaymentEnv, makePaymentUser, resetMockFns } from "./__helpers__/payment-test-mocks";

jest.mock("@/auth", () => ({ auth: jest.fn() }));

jest.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
  },
}));

const stripeMock = {
  prices: {
    retrieve: jest.fn(),
  },
  checkout: {
    sessions: {
      create: jest.fn(),
    },
  },
};

jest.mock("@/lib/stripe", () => ({
  getStripe: jest.fn(() => stripeMock),
}));

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { createTopupCheckoutSession } from "../create-topup-checkout";

describe("createTopupCheckoutSession", () => {
  beforeEach(() => {
    resetMockFns(
      auth as any,
      prisma.user.findUnique as any,
      stripeMock.prices.retrieve as any,
      stripeMock.checkout.sessions.create as any,
    );

    applyPaymentEnv({
      NEXT_PUBLIC_ENABLE_STRIPE_MOCK: "false",
      NEXTAUTH_URL: "http://localhost:3000",
      STRIPE_TOPUP_1000_PRICE_ID: "price_topup_1000",
      STRIPE_TOPUP_5000_PRICE_ID: "price_topup_5000",
      STRIPE_TOPUP_20000_PRICE_ID: "price_topup_20000",
    });

    (auth as any).mockResolvedValue({ user: { id: "user-1", email: "user@test.com" } });
    (prisma.user.findUnique as any).mockResolvedValue(makePaymentUser());
    (stripeMock.prices.retrieve as any).mockResolvedValue({ unit_amount: 1000 });
    (stripeMock.checkout.sessions.create as any).mockResolvedValue({ url: "https://checkout.test/topup" });
  });

  it("returns mock checkout url in mock mode", async () => {
    process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK = "true";

    const res = await createTopupCheckoutSession("pack_1000");

    expect(res.url).toBe("/checkout/mock?packId=pack_1000&credits=1000");
    expect(auth).not.toHaveBeenCalled();
  });

  it("throws for invalid pack id", async () => {
    await expect(createTopupCheckoutSession("pack_invalid" as any)).rejects.toThrow("Geçersiz kredi paketi.");
  });

  it("throws when topup price id is missing or dummy", async () => {
    process.env.STRIPE_TOPUP_1000_PRICE_ID = "price_dummy_1000";

    await expect(createTopupCheckoutSession("pack_1000")).rejects.toThrow(
      "STRIPE_TOPUP_1000_PRICE_ID eksik veya geçersiz. Stripe Price ID tanımlayın."
    );
  });

  it("blocks purchase when margin check fails", async () => {
    (stripeMock.prices.retrieve as any).mockResolvedValue({ unit_amount: 100 });

    await expect(createTopupCheckoutSession("pack_1000")).rejects.toThrow(
      "Bu paket güncelleme çalışması nedeniyle geçici olarak pasiftir."
    );
  });

  it("creates payment checkout session with expected metadata", async () => {
    const res = await createTopupCheckoutSession("pack_1000");

    expect(res.url).toBe("https://checkout.test/topup");
    expect(stripeMock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect((stripeMock.checkout.sessions.create as any).mock.calls[0][0]).toMatchObject({
      mode: "payment",
      line_items: [{ price: "price_topup_1000", quantity: 1 }],
      success_url: "http://localhost:3000/dashboard/settings?topup=success",
      cancel_url: "http://localhost:3000/dashboard/settings?topup=canceled",
      metadata: {
        userId: "user-1",
        kind: "CREDIT_TOPUP",
        packId: "pack_1000",
        credits: "1000",
      },
    });
  });
});
