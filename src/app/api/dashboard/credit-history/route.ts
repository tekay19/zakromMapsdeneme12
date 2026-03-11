import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCreditHistory } from "@/app/actions/get-credit-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseLimit(raw: string | null, fallback = 50) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(1, Math.floor(value)), 100);
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  try {
    const limit = parseLimit(request.nextUrl.searchParams.get("limit"));
    const data = await getCreditHistory(limit);
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "CREDIT_HISTORY_FAILED", error: error?.message || "Kredi geçmişi yüklenemedi." },
      { status: 500 }
    );
  }
}
