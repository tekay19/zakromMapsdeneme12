import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { getCreditSummary } from "@/app/actions/get-credit-history";
import { jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  try {
    const data = await getCreditSummary();
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "CREDIT_SUMMARY_FAILED",
      fallbackMessage: "Ozet yuklenemedi.",
    });
  }
}
