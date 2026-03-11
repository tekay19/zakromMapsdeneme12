import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAnalyticsSummary } from "@/app/actions/get-analytics-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getAnalyticsSummary();
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "ANALYTICS_SUMMARY_FAILED", error: error?.message || "Analiz özeti yüklenemedi." },
      { status: 500 }
    );
  }
}
