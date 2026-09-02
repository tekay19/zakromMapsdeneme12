import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const stripeRefundCreateMock = jest.fn();
const logAuditEventMock = jest.fn();

const prismaMock = {
  paymentRecord: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    upsert: jest.fn(),
  },
  refundRequest: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  refundRecord: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

jest.mock("@/lib/stripe", () => ({
  getStripe: jest.fn(() => ({
    refunds: {
      create: (...args: any[]) => stripeRefundCreateMock(...args),
    },
  })),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

const applyRefundCreditClawbackMock = jest.fn(async () => null);

jest.mock("@/lib/billing/refund-clawback", () => ({
  applyRefundCreditClawback: (...args: any[]) => applyRefundCreditClawbackMock(...args),
}));

import { createRefundRequest, createStripeRefundRecord } from "../refunds";

describe("refund service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("blocks duplicate active refund requests for the same payment", async () => {
    (prismaMock.paymentRecord.findUnique as any).mockResolvedValue({
      id: "pay_1",
      userId: "user_1",
      kind: "CREDIT_TOPUP",
      status: "SUCCEEDED",
      provider: "stripe",
      currency: "usd",
      amountCaptured: 5000,
      amountRefunded: 0,
      stripeChargeId: "ch_1",
      stripePaymentIntentId: "pi_1",
      stripeCheckoutSessionId: "cs_1",
      stripeInvoiceId: null,
    });
    (prismaMock.refundRequest.findFirst as any).mockResolvedValue({
      id: "rr_existing",
      status: "PENDING",
    });

    await expect(
      createRefundRequest({
        userId: "user_1",
        paymentRecordId: "pay_1",
        reason: "Beklenmeyen odeme sorunu",
        requestId: "req_1",
      })
    ).rejects.toThrow("zaten aktif bir iade talebi");
  });

  it("creates a stripe refund and marks the request completed on success", async () => {
    (prismaMock.refundRecord.findUnique as any).mockResolvedValue(null);
    (prismaMock.refundRequest.findUnique as any).mockResolvedValue({
      id: "rr_1",
      paymentRecordId: "pay_1",
      requestedAmount: 1000,
      reason: "Iade testi",
      paymentRecord: {
        id: "pay_1",
        userId: "user_1",
        kind: "SUBSCRIPTION_RENEWAL",
        status: "SUCCEEDED",
        provider: "stripe",
        currency: "usd",
        amountCaptured: 5000,
        amountRefunded: 0,
        stripeChargeId: "ch_1",
        stripePaymentIntentId: "pi_1",
        stripeCheckoutSessionId: null,
        stripeInvoiceId: "in_1",
      },
    });
    (prismaMock.refundRecord.findFirst as any).mockResolvedValue(null);
    (prismaMock.refundRecord.create as any).mockResolvedValue({
      id: "rf_1",
      paymentRecordId: "pay_1",
      refundRequestId: "rr_1",
      reason: "Iade testi",
      amount: 1000,
      currency: "usd",
    });
    stripeRefundCreateMock.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      failure_reason: null,
    });
    (prismaMock.refundRecord.update as any).mockResolvedValue({
      id: "rf_1",
      paymentRecordId: "pay_1",
      refundRequestId: "rr_1",
      reason: "Iade testi",
      amount: 1000,
      currency: "usd",
    });
    (prismaMock.paymentRecord.findUnique as any).mockResolvedValue({
      id: "pay_1",
      amountCaptured: 5000,
      status: "SUCCEEDED",
      refundRecords: [{ amount: 1000 }],
    });
    (prismaMock.paymentRecord.update as any).mockResolvedValue({ id: "pay_1", amountRefunded: 1000, status: "PARTIALLY_REFUNDED" });
    (prismaMock.refundRequest.update as any).mockResolvedValue({ id: "rr_1", status: "COMPLETED" });

    const refundRecord = await createStripeRefundRecord({
      actorUserId: "admin_1",
      actorRole: "SUPER_ADMIN",
      refundRequestId: "rr_1",
      idempotencyKey: "refund-request:rr_1",
      requestId: "req_2",
    });

    expect(stripeRefundCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_intent: "pi_1",
        amount: 1000,
      }),
      expect.objectContaining({
        idempotencyKey: "refund-request:rr_1",
      })
    );
    expect(prismaMock.refundRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "COMPLETED",
        }),
      })
    );
    expect(refundRecord.id).toBe("rf_1");
    // A settled refund must hand the granted credits back through the clawback.
    expect(applyRefundCreditClawbackMock).toHaveBeenCalledWith("pay_1");
  });
});
