import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { PLANS } from "@/lib/plans";
import { applyPaymentEnv, makePaymentUser, resetMockFns } from "./__helpers__/payment-test-mocks";

jest.mock("@/auth", () => ({ auth: jest.fn() }));

jest.mock("@/lib/prisma", () => {
  const tx = {
    $executeRaw: jest.fn(async () => undefined),
    user: {
      update: jest.fn(),
    },
    creditTransaction: {
      create: jest.fn(),
    },
  };

  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(async (cb: any) => cb(tx)),
    __tx: tx,
  };

  return { prisma };
});

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { processMockPayment } from "../mock-payment";

describe("processMockPayment", () => {
  beforeEach(() => {
    const tx = (prisma as any).__tx;
    resetMockFns(
      auth as any,
      prisma.user.findUnique as any,
      prisma.$transaction as any,
      tx.user.update as any,
      tx.creditTransaction.create as any,
    );

    applyPaymentEnv({ NEXT_PUBLIC_ENABLE_STRIPE_MOCK: "true" });
    (auth as any).mockResolvedValue({ user: { id: "user-12345678" } });
    (prisma.user.findUnique as any).mockResolvedValue(
      makePaymentUser({ id: "user-12345678", credits: 0 })
    );
    (prisma.$transaction as any).mockImplementation(async (cb: any) => cb((prisma as any).__tx));
  });

  it("throws when mock payments are disabled", async () => {
    process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK = "false";

    await expect(processMockPayment({ type: "subscription", tier: "PRO" })).rejects.toThrow(
      "Mock payments are disabled."
    );
  });

  it("processes mock subscription and records only the granted delta", async () => {
    const tx = (prisma as any).__tx;

    const res = await processMockPayment({ type: "subscription", tier: "PRO" });

    expect(res).toEqual({ success: true, redirectUrl: "/dashboard/settings?success=true" });
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect((tx.user.update as any).mock.calls[0][0]).toMatchObject({
      where: { id: "user-12345678" },
      data: {
        subscriptionTier: "PRO",
        credits: PLANS.PRO.credits,
      },
    });
    expect(tx.creditTransaction.create).toHaveBeenCalledTimes(1);
    expect((tx.creditTransaction.create as any).mock.calls[0][0]).toMatchObject({
      data: {
        userId: "user-12345678",
        amount: PLANS.PRO.credits,
        type: "SUBSCRIPTION_RENEWAL",
      },
    });
  });

  it("preserves a higher existing balance for mock subscriptions", async () => {
    const tx = (prisma as any).__tx;
    (prisma.user.findUnique as any).mockResolvedValue(
      makePaymentUser({ id: "user-12345678", credits: PLANS.BUSINESS.credits })
    );

    const res = await processMockPayment({ type: "subscription", tier: "PRO" });

    expect(res).toEqual({ success: true, redirectUrl: "/dashboard/settings?success=true" });
    expect((tx.user.update as any).mock.calls[0][0]).toMatchObject({
      where: { id: "user-12345678" },
      data: {
        credits: PLANS.BUSINESS.credits,
      },
    });
    expect((tx.creditTransaction.create as any).mock.calls[0][0]).toMatchObject({
      data: {
        userId: "user-12345678",
        amount: 0,
        type: "SUBSCRIPTION_RENEWAL",
      },
    });
  });

  it("processes mock topup and records purchase transaction", async () => {
    const tx = (prisma as any).__tx;

    const res = await processMockPayment({ type: "topup", credits: 1000, packId: "pack_1000" });

    expect(res).toEqual({ success: true, redirectUrl: "/dashboard/settings?topup=success" });
    expect(tx.user.update).toHaveBeenCalledTimes(1);
    expect((tx.user.update as any).mock.calls[0][0]).toMatchObject({
      where: { id: "user-12345678" },
      data: {
        credits: { increment: 1000 },
      },
    });
    expect(tx.creditTransaction.create).toHaveBeenCalledTimes(1);
    expect((tx.creditTransaction.create as any).mock.calls[0][0]).toMatchObject({
      data: {
        userId: "user-12345678",
        amount: 1000,
        type: "PURCHASE",
      },
    });
  });

  it("throws on invalid parameters", async () => {
    await expect(processMockPayment({ type: "subscription", tier: "FREE" as any })).rejects.toThrow(
      "Gecersiz plan."
    );

    await expect(processMockPayment({ type: "topup", credits: 0 })).rejects.toThrow(
      "Gecersiz odeme parametreleri."
    );
  });
});
