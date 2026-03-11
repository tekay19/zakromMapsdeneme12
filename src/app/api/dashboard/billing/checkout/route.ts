import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { createCheckoutSession } from "@/app/actions/create-checkout";
import type { SubscriptionTier } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSubscriptionTier(value: unknown): value is SubscriptionTier {
  return value === "FREE" || value === "STARTER" || value === "PRO" || value === "BUSINESS";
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

  if (!isSubscriptionTier(body?.tier)) {
    return NextResponse.json({ ok: false, code: "INVALID_TIER", error: "Geçersiz plan." }, { status: 400 });
  }

  try {
    const data = await createCheckoutSession(body.tier);
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "CHECKOUT_FAILED", error: error?.message || "Ödeme oturumu başlatılamadı." },
      { status: 500 }
    );
  }
}
