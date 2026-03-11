import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCreditSummary } from "@/app/actions/get-credit-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getCreditSummary();
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "CREDIT_SUMMARY_FAILED", error: error?.message || "Özet yüklenemedi." },
      { status: 500 }
    );
  }
}
