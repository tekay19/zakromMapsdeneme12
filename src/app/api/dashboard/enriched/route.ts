import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { getEnrichedPlaces } from "@/app/actions/get-enriched-places";
import { jsonBadRequest, jsonErrorFromUnknown, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  placeIds: z.array(z.string().trim().min(1)).min(1).max(200),
});

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonBadRequest("Invalid JSON body", "INVALID_BODY");
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonBadRequest(parsed.error.issues[0]?.message || "Invalid payload", "INVALID_PAYLOAD");
  }

  try {
    const updates = await getEnrichedPlaces(parsed.data.placeIds);
    return NextResponse.json({ ok: true, updates }, { status: 200 });
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "ENRICHED_FETCH_FAILED",
      fallbackMessage: "Fetch failed",
    });
  }
}
