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
  billingPortal: {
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
import { createCustomerPortalSession } from "../create-portal";

describe("createCustomerPortalSession", () => {
  beforeEach(() => {
    resetMockFns(auth as any, prisma.user.findUnique as any, stripeMock.billingPortal.sessions.create as any);
    applyPaymentEnv({
      NEXT_PUBLIC_ENABLE_STRIPE_MOCK: "false",
      NEXTAUTH_URL: "http://localhost:3000",
    });
  });

  it("returns settings url in mock mode", async () => {
    process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK = "true";

    const res = await createCustomerPortalSession();

    expect(res).toEqual({ url: "/dashboard/settings" });
    expect(auth).not.toHaveBeenCalled();
  });

  it("returns authorization error when user is not logged in", async () => {
    (auth as any).mockResolvedValue(null);

    const res = await createCustomerPortalSession();

    expect(res).toEqual({ error: "Yetkisiz erişim. Lütfen giriş yapın." });
  });

  it("returns subscription error when stripe customer id is missing", async () => {
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue(makePaymentUser({ stripeCustomerId: null }));

    const res = await createCustomerPortalSession();

    expect(res).toEqual({ error: "Abonelik bulunamadı. Lütfen önce bir plan seçin." });
  });

  it("returns portal session url on success", async () => {
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue(makePaymentUser({ stripeCustomerId: "cus_123" }));
    (stripeMock.billingPortal.sessions.create as any).mockResolvedValue({ url: "https://portal.test/session" });

    const res = await createCustomerPortalSession();

    expect(res).toEqual({ url: "https://portal.test/session" });
    expect(stripeMock.billingPortal.sessions.create).toHaveBeenCalledWith({
      customer: "cus_123",
      return_url: "http://localhost:3000/dashboard/settings",
    });
  });

  it("returns fallback error when stripe throws", async () => {
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue(makePaymentUser({ stripeCustomerId: "cus_123" }));
    (stripeMock.billingPortal.sessions.create as any).mockRejectedValue(new Error("stripe down"));

    const res = await createCustomerPortalSession();

    expect(res).toEqual({ error: "Portal oturumu oluşturulamadı. Lütfen daha sonra tekrar deneyin." });
  });
});
