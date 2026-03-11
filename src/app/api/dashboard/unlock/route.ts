import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { unlockEmails } from "@/app/actions/unlock-emails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  placeIds: z.array(z.string().trim().min(1)).min(1).max(200),
});

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid payload" },
      { status: 400 }
    );
  }

  try {
    const result = await unlockEmails(parsed.data.placeIds);
    const status = result.ok ? 200 : 400;
    return NextResponse.json(result, { status });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Unlock failed" },
      { status: 500 }
    );
  }
}
