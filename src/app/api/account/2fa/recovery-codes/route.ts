import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonNotFound, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { countRemainingRecoveryCodes, replaceRecoveryCodes } from "@/lib/auth/recovery-code";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import {
  clearUserStepUpCookie,
  clearUserStepUpSession,
  extractUserStepUpPayload,
  requireUserStepUp,
  UserStepUpFailedError,
  UserStepUpRateLimitedError,
  UserStepUpRequiredError,
  UserStepUpUnavailableError,
  userStepUpErrorResponse,
} from "@/lib/auth/step-up";
import { prisma } from "@/lib/prisma";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";

export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const remaining = await countRemainingRecoveryCodes(userId);
  return NextResponse.json({ ok: true, remaining });
}

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(request);
  const userAgent = getUserAgent(request);
  const { allowed, retryAfter } = await rateLimit(`2fa:recovery:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }

  try {
    await requireUserStepUp({
      userId,
      action: "recovery_codes_regenerate",
      payload: extractUserStepUpPayload(body),
      request,
    });
  } catch (error) {
    if (
      error instanceof UserStepUpRequiredError ||
      error instanceof UserStepUpFailedError ||
      error instanceof UserStepUpRateLimitedError ||
      error instanceof UserStepUpUnavailableError
    ) {
      return userStepUpErrorResponse(error);
    }
    throw error;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      twoFactorTotpEnabled: true,
    },
  });

  if (!user) {
    return jsonNotFound("Kullanici bulunamadi.", "USER_NOT_FOUND");
  }

  if (!user.twoFactorTotpEnabled) {
    return jsonBadRequest("Recovery code'lar icin once authenticator etkin olmali.", "TOTP_REQUIRED");
  }

  const recoveryCodes = await replaceRecoveryCodes(userId);
  await invalidateUserSessions(userId, { rotateSessionNonce: true });
  await clearUserStepUpSession(userId);

  await logAuditEvent({
    userId,
    action: "2FA_RECOVERY_CODES_REGENERATED",
    ip: clientId,
    userAgent,
    metadata: {
      count: recoveryCodes.length,
    },
  });

  const response = NextResponse.json({ ok: true, recoveryCodes, remaining: recoveryCodes.length });
  clearUserStepUpCookie(response);
  return response;
}
