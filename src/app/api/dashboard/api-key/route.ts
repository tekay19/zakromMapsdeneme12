import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { generateApiKey, getApiKeyStatus, revokeApiKey } from "@/app/actions/api-key";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ensureAuthorized() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export async function GET() {
  const unauthorized = await ensureAuthorized();
  if (unauthorized) return unauthorized;

  try {
    const data = await getApiKeyStatus();
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "API_KEY_STATUS_FAILED", error: error?.message || "API anahtarı durumu okunamadı." },
      { status: 500 }
    );
  }
}

export async function POST() {
  const unauthorized = await ensureAuthorized();
  if (unauthorized) return unauthorized;

  try {
    const data = await generateApiKey();
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "API_KEY_GENERATE_FAILED", error: error?.message || "API anahtarı üretilemedi." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const unauthorized = await ensureAuthorized();
  if (unauthorized) return unauthorized;

  try {
    const data = await revokeApiKey();
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "API_KEY_REVOKE_FAILED", error: error?.message || "API anahtarı iptal edilemedi." },
      { status: 500 }
    );
  }
}
