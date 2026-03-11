import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { createTopupCheckoutSession } from "@/app/actions/create-topup-checkout";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CreditPackId = "pack_1000" | "pack_5000" | "pack_20000";

function isCreditPackId(value: unknown): value is CreditPackId {
  return value === "pack_1000" || value === "pack_5000" || value === "pack_20000";
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, code: "INVALID_BODY", error: "Geçersiz istek gövdesi." }, { status: 400 });
  }

  if (!isCreditPackId(body?.packId)) {
    return NextResponse.json({ ok: false, code: "INVALID_PACK", error: "Geçersiz kredi paketi." }, { status: 400 });
  }

  try {
    const data = await createTopupCheckoutSession(body.packId);
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "TOPUP_FAILED", error: error?.message || "Kredi yükleme oturumu başlatılamadı." },
      { status: 500 }
    );
  }
}
