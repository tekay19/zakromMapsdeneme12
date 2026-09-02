import { beforeEach, describe, expect, it, jest } from "@jest/globals";

let paymentRecord: any = null;
let grantTransaction: any = null;
let existingClawbacks: any[] = [];
let lockedCredits = 0;

const txMock = {
  $queryRaw: jest.fn(async () => [{ credits: lockedCredits }]),
  creditTransaction: {
    findMany: jest.fn(async () => existingClawbacks),
    create: jest.fn(async () => ({ id: "tx-clawback" })),
  },
  user: { update: jest.fn(async () => ({})) },
};

const prismaMock = {
  paymentRecord: { findUnique: jest.fn(async () => paymentRecord) },
  creditTransaction: { findFirst: jest.fn(async () => grantTransaction) },
  $transaction: jest.fn(async (cb: any) => cb(txMock)),
};

jest.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
jest.mock("@/lib/auth/audit", () => ({ logAuditEvent: jest.fn(async () => undefined) }));

import { applyRefundCreditClawback } from "../refund-clawback";

describe("refund credit clawback (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    existingClawbacks = [];
    paymentRecord = {
      id: "pay-1",
      userId: "user-1",
      kind: "CREDIT_TOPUP",
      amountCaptured: 5000,
      amountRefunded: 5000,
      stripeCheckoutSessionId: "cs_1",
      stripeInvoiceId: null,
    };
    grantTransaction = { id: "tx-grant", amount: 1000 };
    lockedCredits = 1000;
  });

  it("takes back every credit granted by a fully refunded topup", async () => {
    const result = await applyRefundCreditClawback("pay-1");

    expect(result).toEqual(expect.objectContaining({ clawedBack: 1000, shortfall: 0 }));
    expect(txMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-1" }, data: expect.objectContaining({ credits: 0 }) })
    );
    expect(txMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "user-1",
          amount: -1000,
          type: "REFUND_CLAWBACK",
          metadata: expect.objectContaining({ paymentRecordId: "pay-1" }),
        }),
      })
    );
  });

  it("stops at zero when the user already spent part of the refunded credits", async () => {
    lockedCredits = 300;

    const result = await applyRefundCreditClawback("pay-1");

    expect(result).toEqual(expect.objectContaining({ clawedBack: 300, shortfall: 700 }));
    expect(txMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ credits: 0 }) })
    );
    expect(txMock.creditTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ amount: -300, metadata: expect.objectContaining({ shortfall: 700 }) }) })
    );
  });

  it("claws back proportionally on a partial refund", async () => {
    paymentRecord.amountRefunded = 2500;

    const result = await applyRefundCreditClawback("pay-1");

    expect(result).toEqual(expect.objectContaining({ clawedBack: 500 }));
  });

  it("is idempotent across repeated webhook deliveries", async () => {
    existingClawbacks = [{ amount: -1000 }];

    const result = await applyRefundCreditClawback("pay-1");

    expect(result).toEqual(expect.objectContaining({ clawedBack: 0 }));
    expect(txMock.user.update).not.toHaveBeenCalled();
    expect(txMock.creditTransaction.create).not.toHaveBeenCalled();
  });

  it("does nothing when nothing was refunded", async () => {
    paymentRecord.amountRefunded = 0;

    const result = await applyRefundCreditClawback("pay-1");

    expect(result).toBeNull();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("drops the user to FREE when a subscription payment is fully refunded", async () => {
    paymentRecord.kind = "SUBSCRIPTION_CHECKOUT";
    grantTransaction = { id: "tx-grant", amount: 450 };
    lockedCredits = 450;

    await applyRefundCreditClawback("pay-1");

    expect(txMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ credits: 0, subscriptionTier: "FREE", stripeSubscriptionId: null }),
      })
    );
  });
});
