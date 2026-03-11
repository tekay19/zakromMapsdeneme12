import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { createCustomerPortalSession } from "@/app/actions/create-portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, code: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await createCustomerPortalSession();
    if ((data as any)?.error) {
      return NextResponse.json(
        { ok: false, code: "PORTAL_FAILED", error: (data as any).error },
        { status: 400 }
      );
    }
    return NextResponse.json({ ok: true, data });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "PORTAL_FAILED", error: error?.message || "Müşteri portalı açılamadı." },
      { status: 500 }
    );
  }
}
