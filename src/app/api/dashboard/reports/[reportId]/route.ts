import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { getSearchReport } from "@/app/actions/get-search-report";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  props: { params: Promise<{ reportId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  const params = await props.params;
  const reportId = String(params.reportId || "").trim();
  if (!reportId) {
    return jsonBadRequest("reportId gerekli.", "INVALID_REPORT_ID");
  }

  try {
    const data = await getSearchReport(reportId);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "REPORT_DETAIL_FAILED",
      fallbackMessage: "Rapor yuklenemedi.",
    });
  }
}
