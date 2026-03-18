import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { createStripeRefundRecord } from "@/lib/billing/refunds";
import { getRequestMeta } from "@/lib/auth/request-meta";

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin("manage_refunds");
    const body = await readOptionalAdminJsonBody(request);

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "refund_mutation",
      payload: extractAdminStepUpPayload(body),
      request,
    });

    const paymentRecordId = typeof body.paymentRecordId === "string" ? body.paymentRecordId.trim() : "";
    const refundRequestId = typeof body.refundRequestId === "string" ? body.refundRequestId.trim() : "";
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const amount = typeof body.amount === "number" ? Math.floor(body.amount) : null;

    if (!paymentRecordId && !refundRequestId) {
      return Response.json({ error: "paymentRecordId veya refundRequestId gereklidir." }, { status: 400 });
    }

    if (!idempotencyKey) {
      return Response.json({ error: "Idempotency key gereklidir." }, { status: 400 });
    }

    const requestMeta = await getRequestMeta(request);
    const refundRecord = await createStripeRefundRecord({
      actorUserId: admin.userId,
      actorRole: admin.role,
      paymentRecordId: paymentRecordId || null,
      refundRequestId: refundRequestId || null,
      amount,
      reason,
      requestId: requestMeta.requestId,
      idempotencyKey,
    });

    return Response.json({ success: true, refundRecord });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
