import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonError, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { decryptSecret } from "@/lib/auth/encryption";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { replaceRecoveryCodes } from "@/lib/auth/recovery-code";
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
import { verifyTotp } from "@/lib/auth/totp";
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
  const { allowed, retryAfter } = await rateLimit(`2fa:totp:verify:${userId}`, { limit: 8, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: {
    secret?: string;
    code?: string;
    token?: string;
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
      action: "two_factor_totp_verify",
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

  const code = (body.code ?? body.token ?? "").trim();
  if (!code) {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  // Read the pending secret from DB (stored encrypted during setup).
  // Falls back to client-provided secret for backward compatibility.
  let secret = "";
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { totpSecretEnc: true, twoFactorTotpEnabled: true, twoFactorEmailEnabled: true },
  });

  if (user?.totpSecretEnc && !user.twoFactorTotpEnabled) {
    // Pending secret from setup step — decrypt it
    try {
      secret = decryptSecret(user.totpSecretEnc);
    } catch {
      return jsonError({
        status: 500,
        code: "TOTP_DECRYPTION_FAILED",
        message: "TOTP secret cozulemedi. Lutfen kurulumu yeniden baslatin.",
      });
    }
  } else if (body.secret) {
    // Backward compatibility: accept client-provided secret
    secret = body.secret;
  }

  if (!secret) {
    return jsonBadRequest("Oncelikle TOTP kurulumunu baslatin.", "SETUP_REQUIRED");
  }

  const isValid = verifyTotp(code, secret);
  if (!isValid) {
    return jsonBadRequest("Kod dogrulanamadi.", "INVALID_TOTP_CODE");
  }

  // Secret is already encrypted in DB from setup step.
  // Just enable TOTP.
  await prisma.user.update({
    where: { id: userId },
    data: buildTwoFactorStateUpdate({
      twoFactorEmailEnabled: user?.twoFactorEmailEnabled,
      twoFactorTotpEnabled: true,
    }),
  });
  const recoveryCodes = await replaceRecoveryCodes(userId);
  await invalidateUserSessions(userId, { rotateSessionNonce: true });
  await clearUserStepUpSession(userId);

  await logAuditEvent({
    userId,
    action: "2FA_TOTP_ENABLED",
    ip: clientId,
    userAgent,
  });

  const response = NextResponse.json({ ok: true, recoveryCodes });
  clearUserStepUpCookie(response);
  return response;
}
