import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSearchReport } from "@/app/actions/get-search-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  props: { params: Promise<{ reportId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  const params = await props.params;
  const reportId = String(params.reportId || "").trim();
  if (!reportId) {
    return NextResponse.json({ ok: false, code: "INVALID_REPORT_ID", error: "reportId gerekli." }, { status: 400 });
  }

  try {
    const data = await getSearchReport(reportId);
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "REPORT_DETAIL_FAILED", error: error?.message || "Rapor yüklenemedi." },
      { status: 500 }
    );
  }
}
