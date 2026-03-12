import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { getSearchHistory } from "@/app/actions/get-search-history";
import { jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseLimit(raw: string | null, fallback = 30) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(1, Math.floor(value)), 50);
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  try {
    const limit = parseLimit(request.nextUrl.searchParams.get("limit"));
    const data = await getSearchHistory(limit);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "SEARCH_HISTORY_FETCH_FAILED",
      fallbackMessage: "Arama gecmisi yuklenemedi.",
    });
  }
}
