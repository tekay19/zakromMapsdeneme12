import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { getEnrichedPlaces } from "@/app/actions/get-enriched-places";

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
    const updates = await getEnrichedPlaces(parsed.data.placeIds);
    return NextResponse.json({ ok: true, updates }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Fetch failed" },
      { status: 500 }
    );
  }
}
