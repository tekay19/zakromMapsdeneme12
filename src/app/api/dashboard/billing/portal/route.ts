import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { createCustomerPortalSession } from "@/app/actions/create-portal";
import { jsonError, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  try {
    const data = await createCustomerPortalSession();
    if ((data as any)?.error) {
      return jsonError({
        status: 400,
        code: "PORTAL_FAILED",
        message: String((data as any).error),
      });
    }

    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "PORTAL_FAILED",
      fallbackMessage: "Musteri portali acilamadi.",
    });
  }
}
