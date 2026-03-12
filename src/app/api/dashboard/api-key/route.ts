import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { generateApiKey, getApiKeyStatus, revokeApiKey } from "@/app/actions/api-key";
import { jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ensureAuthorized() {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }
  return null;
}

export async function GET() {
  const unauthorized = await ensureAuthorized();
  if (unauthorized) return unauthorized;

  try {
    const data = await getApiKeyStatus();
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "API_KEY_STATUS_FAILED",
      fallbackMessage: "API anahtari durumu okunamadi.",
    });
  }
}

export async function POST() {
  const unauthorized = await ensureAuthorized();
  if (unauthorized) return unauthorized;

  try {
    const data = await generateApiKey();
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "API_KEY_GENERATE_FAILED",
      fallbackMessage: "API anahtari uretilemedi.",
    });
  }
}

export async function DELETE() {
  const unauthorized = await ensureAuthorized();
  if (unauthorized) return unauthorized;

  try {
    const data = await revokeApiKey();
    return NextResponse.json({ ok: true, data });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "API_KEY_REVOKE_FAILED",
      fallbackMessage: "API anahtari iptal edilemedi.",
    });
  }
}
