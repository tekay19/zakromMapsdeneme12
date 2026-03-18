import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";
import { createRefundRequest, listRefundDashboardData } from "@/lib/billing/refunds";
import { getRequestMeta } from "@/lib/auth/request-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  try {
    const data = await listRefundDashboardData(session.user.id);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "REFUND_DASHBOARD_FAILED",
      fallbackMessage: "Iade verileri yuklenemedi.",
    });
  }
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  let body: { paymentRecordId?: string; reason?: string } | null = null;
  try {
    body = await request.json();
  } catch {
    return jsonBadRequest("Gecersiz istek govdesi.", "INVALID_BODY");
  }

  const paymentRecordId = String(body?.paymentRecordId || "").trim();
  const reason = String(body?.reason || "").trim();
  if (!paymentRecordId || reason.length < 10) {
    return jsonBadRequest("Odeme secimi ve en az 10 karakterlik iade nedeni gereklidir.", "INVALID_REFUND_REQUEST");
  }

  try {
    const requestMeta = await getRequestMeta(request);
    const data = await createRefundRequest({
      userId: session.user.id,
      paymentRecordId,
      reason,
      requestId: requestMeta.requestId,
    });
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "REFUND_REQUEST_CREATE_FAILED",
      fallbackMessage: "Iade talebi olusturulamadi.",
    });
  }
}
