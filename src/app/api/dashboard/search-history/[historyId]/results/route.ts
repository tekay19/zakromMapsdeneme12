import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { getSearchHistoryResults } from "@/app/actions/get-search-history-results";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  props: { params: Promise<{ historyId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  const params = await props.params;
  const historyId = String(params.historyId || "").trim();
  if (!historyId) {
    return jsonBadRequest("historyId gerekli.", "INVALID_HISTORY_ID");
  }

  try {
    const data = await getSearchHistoryResults(historyId);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "SEARCH_HISTORY_RESULTS_FAILED",
      fallbackMessage: "Arama sonucu yuklenemedi.",
    });
  }
}
