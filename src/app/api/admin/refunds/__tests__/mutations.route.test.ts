import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const requireAdminMock = jest.fn();
const adminErrorResponseMock = jest.fn((error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : "admin error" },
    { status: 500 }
  )
);

const extractAdminStepUpPayloadMock = jest.fn((body: any) => body?.stepUp ?? null);
const readOptionalAdminJsonBodyMock = jest.fn(async (request: Request) => {
  try {
    return await request.json();
  } catch {
    return {};
  }
});
const requireAdminStepUpMock = jest.fn(async () => undefined);

const approveRefundRequestMock = jest.fn();
const rejectRefundRequestMock = jest.fn();
const createStripeRefundRecordMock = jest.fn();
const getRequestMetaMock = jest.fn(async () => ({ requestId: "req-test-1" }));

jest.mock("@/lib/auth/admin-guard", () => ({
  requireAdmin: (...args: any[]) => requireAdminMock(...args),
  adminErrorResponse: (...args: any[]) => adminErrorResponseMock(...args),
}));

jest.mock("@/lib/admin/step-up", () => ({
  extractAdminStepUpPayload: (...args: any[]) => extractAdminStepUpPayloadMock(...args),
  readOptionalAdminJsonBody: (...args: any[]) => readOptionalAdminJsonBodyMock(...args),
  requireAdminStepUp: (...args: any[]) => requireAdminStepUpMock(...args),
}));

jest.mock("@/lib/billing/refunds", () => ({
  approveRefundRequest: (...args: any[]) => approveRefundRequestMock(...args),
  rejectRefundRequest: (...args: any[]) => rejectRefundRequestMock(...args),
  createStripeRefundRecord: (...args: any[]) => createStripeRefundRecordMock(...args),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: (...args: any[]) => getRequestMetaMock(...args),
}));

import { POST as approveRefundPost } from "../[id]/approve/route";
import { POST as rejectRefundPost } from "../[id]/reject/route";
import { POST as createRefundPost } from "../create/route";

describe("admin refund mutation routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      userId: "admin-1",
      role: "SUPER_ADMIN",
      email: "admin@example.com",
    });
    getRequestMetaMock.mockResolvedValue({ requestId: "req-test-1" });
  });

  it("approves refund requests through a step-up protected flow", async () => {
    approveRefundRequestMock.mockResolvedValue({ id: "refund-request-1", status: "APPROVED" });

    const response = await approveRefundPost(
      new Request("http://localhost/api/admin/refunds/refund-request-1/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          note: "Approved after review",
          stepUp: { method: "totp", value: "123456" },
        }),
      }),
      { params: Promise.resolve({ id: "refund-request-1" }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_refunds");
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "refund_mutation",
        payload: { method: "totp", value: "123456" },
      })
    );
    expect(approveRefundRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        refundRequestId: "refund-request-1",
        actorUserId: "admin-1",
        requestId: "req-test-1",
      })
    );
  });

  it("rejects refund requests with an audited admin note", async () => {
    rejectRefundRequestMock.mockResolvedValue({ id: "refund-request-2", status: "REJECTED" });

    const response = await rejectRefundPost(
      new Request("http://localhost/api/admin/refunds/refund-request-2/reject", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          note: "Outside refund window",
          stepUp: { password: "StepUpPassword!234" },
        }),
      }),
      { params: Promise.resolve({ id: "refund-request-2" }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true });
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "refund_mutation",
        payload: { password: "StepUpPassword!234" },
      })
    );
    expect(rejectRefundRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        refundRequestId: "refund-request-2",
        actorUserId: "admin-1",
        note: "Outside refund window",
        requestId: "req-test-1",
      })
    );
  });

  it("creates provider refunds with idempotency metadata", async () => {
    createStripeRefundRecordMock.mockResolvedValue({ id: "refund-record-1", status: "PENDING" });

    const response = await createRefundPost(
      new Request("http://localhost/api/admin/refunds/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          paymentRecordId: "payment-1",
          amount: 2500,
          reason: "Duplicate charge",
          idempotencyKey: "idem-123",
          stepUp: { method: "totp", value: "999999" },
        }),
      })
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true });
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "refund_mutation",
        payload: { method: "totp", value: "999999" },
      })
    );
    expect(createStripeRefundRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "admin-1",
        actorRole: "SUPER_ADMIN",
        paymentRecordId: "payment-1",
        amount: 2500,
        reason: "Duplicate charge",
        idempotencyKey: "idem-123",
        requestId: "req-test-1",
      })
    );
  });
});
