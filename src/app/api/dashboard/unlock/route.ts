import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { unlockEmails } from "@/app/actions/unlock-emails";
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
    const result = await unlockEmails(parsed.data.placeIds);
    const status = result.ok ? 200 : 400;
    return NextResponse.json(
      result.ok
        ? result
        : {
            ...result,
            code: "UNLOCK_FAILED",
            message: result.error || "Unlock failed",
          },
      { status }
    );
  } catch (error) {
    return jsonErrorFromUnknown(error, {
      code: "UNLOCK_FAILED",
      fallbackMessage: "Unlock failed",
    });
  }
}
