import { NextRequest, NextResponse } from "next/server";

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

export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`2fa:totp:disable:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    body = null;
  }

  try {
    await requireUserStepUp({
      userId,
      action: "two_factor_totp_disable",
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

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEmailEnabled: true },
  });

  if (process.env.REQUIRE_2FA === "true" && !user?.twoFactorEmailEnabled) {
    return jsonBadRequest("Global 2FA zorunlu. E-posta 2FA acik olmali.", "EMAIL_2FA_REQUIRED");
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      totpSecretEnc: null,
      ...buildTwoFactorStateUpdate({
        twoFactorEmailEnabled: user?.twoFactorEmailEnabled,
        twoFactorTotpEnabled: false,
      }),
    },
  });
  await prisma.twoFactorRecoveryCode.deleteMany({
    where: { userId },
  });
  await invalidateUserSessions(userId, { rotateSessionNonce: true });
  await clearUserStepUpSession(userId);

  await logAuditEvent({
    userId,
    action: "2FA_TOTP_DISABLED",
    ip: clientId,
    userAgent,
  });

  const response = NextResponse.json({ ok: true });
  clearUserStepUpCookie(response);
  return response;
}
