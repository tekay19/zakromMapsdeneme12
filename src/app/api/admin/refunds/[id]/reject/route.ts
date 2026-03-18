import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { rejectRefundRequest } from "@/lib/billing/refunds";
import { getRequestMeta } from "@/lib/auth/request-meta";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin("manage_refunds");
    const { id } = await params;
    const body = await readOptionalAdminJsonBody(request);

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "refund_mutation",
      payload: extractAdminStepUpPayload(body),
      request,
    });

    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (note.length < 5) {
      return Response.json({ error: "Red nedeni en az 5 karakter olmalidir." }, { status: 400 });
    }

    const requestMeta = await getRequestMeta(request);
    const refundRequest = await rejectRefundRequest({
      refundRequestId: id,
      actorUserId: admin.userId,
      actorRole: admin.role,
      note,
      requestId: requestMeta.requestId,
    });

    return Response.json({ success: true, refundRequest });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
