import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { createTopupCheckoutSession } from "@/app/actions/create-topup-checkout";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CreditPackId = "pack_1000" | "pack_5000" | "pack_20000";

function isCreditPackId(value: unknown): value is CreditPackId {
  return value === "pack_1000" || value === "pack_5000" || value === "pack_20000";
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return jsonBadRequest("Gecersiz istek govdesi.", "INVALID_BODY");
  }

  if (!isCreditPackId(body?.packId)) {
    return jsonBadRequest("Gecersiz kredi paketi.", "INVALID_PACK");
  }

  try {
    const data = await createTopupCheckoutSession(body.packId);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "TOPUP_FAILED",
      fallbackMessage: "Kredi yukleme oturumu baslatilamadi.",
    });
  }
}
