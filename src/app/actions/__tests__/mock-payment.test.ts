import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { PLANS } from "@/lib/plans";
import { applyPaymentEnv, resetMockFns } from "./__helpers__/payment-test-mocks";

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
    (prisma.user.findUnique as any).mockResolvedValue({ id: "user-12345678" });
    (prisma.$transaction as any).mockImplementation(async (cb: any) => cb((prisma as any).__tx));
  });

  it("throws when mock payments are disabled", async () => {
    process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK = "false";

    await expect(processMockPayment({ type: "subscription", tier: "PRO" })).rejects.toThrow(
      "Mock payments are disabled."
    );
  });

  it("processes mock subscription and records renewal transaction", async () => {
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
      "Geçersiz plan."
    );

    await expect(processMockPayment({ type: "topup", credits: 0 })).rejects.toThrow(
      "Geçersiz ödeme parametreleri."
    );
  });
});
