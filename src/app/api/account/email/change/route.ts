import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  jsonBadRequest,
  jsonConflict,
  jsonError,
  jsonNotFound,
  jsonRateLimited,
  jsonUnauthorized,
} from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { sendEmailChangeEmail } from "@/lib/auth/email";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getAppUrl, getClientId, getUserAgent } from "@/lib/auth/request";
import {
  applyUserStepUpSession,
  extractUserStepUpPayload,
  requireUserStepUp,
  UserStepUpFailedError,
  UserStepUpRateLimitedError,
  UserStepUpRequiredError,
  UserStepUpUnavailableError,
  userStepUpErrorResponse,
} from "@/lib/auth/step-up";
import { generateToken } from "@/lib/auth/tokens";
import { isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`email:change:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { newEmail?: string; password?: string; otp?: string };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  const newEmailRaw = body.newEmail ?? "";
  const newEmail = normalizeEmail(newEmailRaw);
  if (!isValidEmail(newEmail)) {
    return jsonBadRequest("Gecersiz e-posta adresi.", "INVALID_EMAIL");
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

  if (user.email && normalizeEmail(user.email) === newEmail) {
    return jsonBadRequest("Yeni e-posta mevcut ile ayni.", "EMAIL_UNCHANGED");
  }

  const existing = await prisma.user.findUnique({ where: { email: newEmail } });
  if (existing) {
    return jsonConflict("Bu e-posta zaten kayitli.", "EMAIL_ALREADY_EXISTS");
  }

  let stepUpResult: Awaited<ReturnType<typeof requireUserStepUp>>;
  try {
    stepUpResult = await requireUserStepUp({
      userId,
      action: "email_change",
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

  await prisma.emailChangeToken.deleteMany({ where: { userId } });
  const { token, tokenHash } = generateToken();
  await prisma.emailChangeToken.create({
    data: {
      userId,
      newEmail,
      tokenHash,
      expires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  const verifyUrl = `${getAppUrl()}/api/account/email/verify?token=${encodeURIComponent(token)}`;
  await sendEmailChangeEmail(newEmail, verifyUrl);
  await logAuditEvent({
    userId,
    action: "EMAIL_CHANGE_REQUESTED",
    ip: clientId,
    userAgent,
    metadata: { newEmail },
  });

  const response = NextResponse.json({ ok: true, message: "Yeni e-posta adresine dogrulama gonderildi." });
  if (!stepUpResult.reusedSession) {
    applyUserStepUpSession(response, req, stepUpResult.sessionId);
  }
  return response;
}
