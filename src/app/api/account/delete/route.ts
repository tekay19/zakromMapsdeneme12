import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  jsonBadRequest,
  jsonError,
  jsonNotFound,
  jsonRateLimited,
  jsonUnauthorized,
} from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import {
  extractUserStepUpPayload,
  requireUserStepUp,
  UserStepUpFailedError,
  UserStepUpRateLimitedError,
  UserStepUpRequiredError,
  UserStepUpUnavailableError,
  userStepUpErrorResponse,
} from "@/lib/auth/step-up";
import { prisma } from "@/lib/prisma";
import { deleteUserAccount } from "@/lib/account/delete-user";

async function handleAccountDelete(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`account:delete:${userId}`, { limit: 3, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { confirm?: string; password?: string; otp?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  if (body.confirm !== "DELETE") {
    return jsonBadRequest("Onay metni hatali.", "INVALID_CONFIRMATION");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
    },
  });

  if (!user) {
    return jsonNotFound("Kullanici bulunamadi.", "USER_NOT_FOUND");
  }

  try {
    await requireUserStepUp({
      userId,
      action: "account_delete",
      payload: extractUserStepUpPayload(body),
      request: req,
    });
  } catch (error) {
    if (
      error instanceof UserStepUpRequiredError ||
      error instanceof UserStepUpFailedError ||
      error instanceof UserStepUpRateLimitedError ||
      error instanceof UserStepUpUnavailableError
    ) {
      if (error instanceof UserStepUpFailedError) {
        await logAuditEvent({
          userId,
          action: "ACCOUNT_DELETE_FAILED",
          ip: clientId,
          userAgent,
          metadata: { reason: "step_up_failed" },
        });
      }
      return userStepUpErrorResponse(error);
    }
    throw error;
  }

  await logAuditEvent({
    userId,
    action: "ACCOUNT_DELETE_REQUESTED",
    ip: clientId,
    userAgent,
  });

  await deleteUserAccount(userId);

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  return handleAccountDelete(req);
}

export async function DELETE(req: Request) {
  return handleAccountDelete(req);
}
