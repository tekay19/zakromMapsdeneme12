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

function parseOffset(raw: string | null) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  try {
    const limit = parseLimit(request.nextUrl.searchParams.get("limit"));
    const offset = parseOffset(request.nextUrl.searchParams.get("offset"));
    const data = await getSearchHistory(limit, offset);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "SEARCH_HISTORY_FETCH_FAILED",
      fallbackMessage: "Arama gecmisi yuklenemedi.",
    });
  }
}
