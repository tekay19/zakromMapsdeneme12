import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getLeads } from "@/app/actions/get-leads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseLimit(raw: string | null, fallback = 150) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(1, Math.floor(value)), 500);
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  try {
    const limit = parseLimit(request.nextUrl.searchParams.get("limit"));
    const data = await getLeads(limit);
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "LEADS_FETCH_FAILED", error: error?.message || "Lead listesi yüklenemedi." },
      { status: 500 }
    );
  }
}
