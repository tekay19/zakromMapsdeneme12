import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSearchReportHistory } from "@/app/actions/get-search-report-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parsePositiveInt(raw: string | null, fallback: number, min: number, max: number) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(min, Math.floor(value)), max);
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  try {
    const limit = parsePositiveInt(request.nextUrl.searchParams.get("limit"), 20, 1, 100);
    const offset = parsePositiveInt(request.nextUrl.searchParams.get("offset"), 0, 0, 1_000_000);
    const query = (request.nextUrl.searchParams.get("query") || "").trim();
    const data = await getSearchReportHistory({ limit, offset, query });
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "REPORT_HISTORY_FAILED", error: error?.message || "Rapor geçmişi yüklenemedi." },
      { status: 500 }
    );
  }
}
