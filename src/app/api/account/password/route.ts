import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  jsonBadRequest,
  jsonRateLimited,
  jsonUnauthorized,
} from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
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
import { isStrongPassword } from "@/lib/auth/validation";
import { prisma } from "@/lib/prisma";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";

async function handlePasswordChange(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`password:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: {
    currentPassword?: string;
    newPassword?: string;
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

  const currentPassword = body.currentPassword ?? "";
  const newPassword = body.newPassword ?? "";
  if (!isStrongPassword(newPassword)) {
    return jsonBadRequest("Yeni sifre yeterince guclu degil.", "WEAK_PASSWORD");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });

  if (user?.passwordHash) {
    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      await logAuditEvent({
        userId,
        action: "PASSWORD_CHANGE_FAILED",
        ip: clientId,
        userAgent,
        metadata: { reason: "invalid_current_password" },
      });
      return userStepUpErrorResponse(new UserStepUpFailedError("Mevcut sifre hatali."));
    }
  }

  try {
    await requireUserStepUp({
      userId,
      action: "password_change",
      payload: extractUserStepUpPayload({
        password: currentPassword,
        ...(body.stepUp || {}),
      }),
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

  const passwordHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      failedLoginCount: 0,
      lockUntil: null,
    },
  });
  await invalidateUserSessions(userId, { rotateSessionNonce: true });
  await clearUserStepUpSession(userId);

  await logAuditEvent({
    userId,
    action: "PASSWORD_CHANGE_SUCCESS",
    ip: clientId,
    userAgent,
  });

  const response = NextResponse.json({ ok: true });
  clearUserStepUpCookie(response);
  return response;
}

export async function POST(req: Request) {
  return handlePasswordChange(req);
}

export async function PUT(req: Request) {
  return handlePasswordChange(req);
}
