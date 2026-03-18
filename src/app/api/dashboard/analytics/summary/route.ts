import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { getAnalyticsSummary } from "@/app/actions/get-analytics-summary";
import { jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  try {
    const data = await getAnalyticsSummary();
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "ANALYTICS_SUMMARY_FAILED",
      fallbackMessage: "Analiz ozeti yuklenemedi.",
    });
  }
}
