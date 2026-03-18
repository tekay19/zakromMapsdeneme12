import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { createCheckoutSession } from "@/app/actions/create-checkout";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";
import type { SubscriptionTier } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isSubscriptionTier(value: unknown): value is SubscriptionTier {
  return value === "FREE" || value === "STARTER" || value === "PRO" || value === "BUSINESS";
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

  if (!isSubscriptionTier(body?.tier)) {
    return jsonBadRequest("Gecersiz plan.", "INVALID_TIER");
  }

  try {
    const data = await createCheckoutSession(body.tier);
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "CHECKOUT_FAILED",
      fallbackMessage: "Odeme oturumu baslatilamadi.",
    });
  }
}
