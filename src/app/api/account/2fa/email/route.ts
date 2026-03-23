import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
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
import { buildTwoFactorStateUpdate } from "@/lib/auth/two-factor";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`2fa:email:${userId}`, { limit: 10, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: {
    enabled?: boolean;
    stepUp?: {
      method?: string;
      value?: string;
      otp?: string;
      code?: string;
      recoveryCode?: string;
      password?: string;
    };
  };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  try {
    await requireUserStepUp({
      userId,
      action: "two_factor_email_toggle",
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
      return userStepUpErrorResponse(error);
    }
    throw error;
  }

  const enabled = Boolean(body.enabled);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorTotpEnabled: true },
  });

  if (!enabled && process.env.REQUIRE_2FA === "true" && !user?.twoFactorTotpEnabled) {
    return jsonBadRequest("Global 2FA zorunlu. Once TOTP etkinlestirin.", "TOTP_REQUIRED");
  }

  await prisma.user.update({
    where: { id: userId },
    data: buildTwoFactorStateUpdate({
      twoFactorEmailEnabled: enabled,
      twoFactorTotpEnabled: user?.twoFactorTotpEnabled,
    }),
  });
  await invalidateUserSessions(userId, { rotateSessionNonce: true });
  await clearUserStepUpSession(userId);

  await logAuditEvent({
    userId,
    action: enabled ? "2FA_EMAIL_ENABLED" : "2FA_EMAIL_DISABLED",
    ip: clientId,
    userAgent,
  });

  const response = NextResponse.json({ ok: true, enabled });
  clearUserStepUpCookie(response);
  return response;
}
