import { beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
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
  billingPortal: {
    sessions: {
      create: jest.fn(),
    },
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

let createCheckoutSession: (tier: "FREE" | "STARTER" | "PRO" | "BUSINESS") => Promise<{ url: string | null | undefined }>;

beforeAll(async () => {
  applyPaymentEnv({
    STRIPE_STARTER_PRICE_ID: "",
    STRIPE_PRO_PRICE_ID: "price_pro_live",
    STRIPE_BUSINESS_PRICE_ID: "price_dummy_business",
  });
  ({ createCheckoutSession } = await import("../create-checkout"));
});

describe("createCheckoutSession", () => {
  beforeEach(() => {
    resetMockFns(
      auth as any,
      (prisma.user.findUnique as any),
      stripeMock.prices.retrieve as any,
      stripeMock.billingPortal.sessions.create as any,
      stripeMock.checkout.sessions.create as any,
    );

    applyPaymentEnv({
      STRIPE_STARTER_PRICE_ID: "",
      STRIPE_PRO_PRICE_ID: "price_pro_live",
      STRIPE_BUSINESS_PRICE_ID: "price_dummy_business",
      NEXT_PUBLIC_ENABLE_STRIPE_MOCK: "false",
      NEXTAUTH_URL: "http://localhost:3000",
    });

    (auth as any).mockResolvedValue({ user: { id: "user-1", email: "user@test.com" } });
    (prisma.user.findUnique as any).mockResolvedValue(makePaymentUser());
    (stripeMock.prices.retrieve as any).mockResolvedValue({ unit_amount: 12_900 });
  });

  it("returns mock checkout url when mock mode is enabled", async () => {
    process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK = "true";

    const res = await createCheckoutSession("PRO");

    expect(res.url).toBe("/checkout/mock?tier=PRO");
    expect(auth).not.toHaveBeenCalled();
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("throws when session is missing", async () => {
    (auth as any).mockResolvedValue(null);

    await expect(createCheckoutSession("PRO")).rejects.toThrow("Ödeme başlatmak için giriş yapmanız gerekiyor.");
  });

  it("returns billing portal url when user already has active subscription", async () => {
    (prisma.user.findUnique as any).mockResolvedValue(
      makePaymentUser({ stripeCustomerId: "cus_123", stripeSubscriptionId: "sub_123" })
    );
    (stripeMock.billingPortal.sessions.create as any).mockResolvedValue({ url: "https://portal.test/session" });

    const res = await createCheckoutSession("PRO");

    expect(res.url).toBe("https://portal.test/session");
    expect(stripeMock.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: "cus_123",
      return_url: "http://localhost:3000/dashboard/settings",
    });
    expect(stripeMock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("throws for FREE tier", async () => {
    await expect(createCheckoutSession("FREE")).rejects.toThrow("FREE planı için ödeme oturumu oluşturulamaz.");
  });

  it("fails fast when plan price id is missing", async () => {
    await expect(createCheckoutSession("STARTER")).rejects.toThrow(
      "STRIPE_STARTER_PRICE_ID eksik veya geçersiz. Stripe Price ID tanımlayın."
    );
  });

  it("fails fast when plan price id is dummy", async () => {
    await expect(createCheckoutSession("BUSINESS")).rejects.toThrow(
      "STRIPE_BUSINESS_PRICE_ID eksik veya geçersiz. Stripe Price ID tanımlayın."
    );
  });

  it("creates subscription checkout session with expected metadata and urls", async () => {
    (stripeMock.checkout.sessions.create as any).mockResolvedValue({ url: "https://checkout.test/sub" });

    const res = await createCheckoutSession("PRO");

    expect(res.url).toBe("https://checkout.test/sub");
    expect(stripeMock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect((stripeMock.checkout.sessions.create as any).mock.calls[0][0]).toMatchObject({
      mode: "subscription",
      line_items: [{ price: "price_pro_live", quantity: 1 }],
      success_url: "http://localhost:3000/dashboard/settings?success=true",
      cancel_url: "http://localhost:3000/dashboard/settings?canceled=true",
      metadata: { userId: "user-1", tier: "PRO" },
    });
  });
});
