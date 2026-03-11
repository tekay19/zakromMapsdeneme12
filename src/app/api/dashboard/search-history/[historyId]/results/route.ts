import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSearchHistoryResults } from "@/app/actions/get-search-history-results";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  props: { params: Promise<{ historyId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  const params = await props.params;
  const historyId = String(params.historyId || "").trim();
  if (!historyId) {
    return NextResponse.json({ ok: false, code: "INVALID_HISTORY_ID", error: "historyId gerekli." }, { status: 400 });
  }

  try {
    const data = await getSearchHistoryResults(historyId);
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "SEARCH_HISTORY_RESULTS_FAILED", error: error?.message || "Arama sonucu yüklenemedi." },
      { status: 500 }
    );
  }
}
