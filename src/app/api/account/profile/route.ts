import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  jsonBadRequest,
  jsonNotFound,
  jsonRateLimited,
  jsonUnauthorized,
} from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { prisma } from "@/lib/prisma";
import { normalizeTwoFactorState } from "@/lib/auth/two-factor";

async function getAuthenticatedUserId() {
  const session = await auth();
  const userId = session?.user?.id;
  return userId ?? null;
}

const SECURITY_EVENT_ACTIONS = [
  "LOGIN_SUCCESS",
  "LOGIN_2FA_SUCCESS",
  "PASSWORD_CHANGE_SUCCESS",
  "EMAIL_CHANGE_REQUESTED",
  "2FA_EMAIL_ENABLED",
  "2FA_EMAIL_DISABLED",
  "2FA_TOTP_ENABLED",
  "2FA_TOTP_DISABLED",
  "2FA_RECOVERY_CODES_REGENERATED",
  "USER_STEP_UP_SUCCEEDED",
  "USER_STEP_UP_FAILED",
] as const;

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const { allowed, retryAfter } = await rateLimit(`profile:get:${userId}`, { limit: 30, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      emailVerified: true,
      createdAt: true,
      lastLoginAt: true,
      lastLoginIp: true,
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: true,
      passwordHash: true,
    },
  });

  if (!user) {
    return jsonNotFound("Kullanici bulunamadi.", "USER_NOT_FOUND");
  }

  const [recoveryCodesRemaining, recentSecurityEvents] = await Promise.all([
    prisma.twoFactorRecoveryCode.count({
      where: {
        userId,
        usedAt: null,
      },
    }),
    prisma.auditLog.findMany({
      where: {
        actorUserId: userId,
        action: {
          in: [...SECURITY_EVENT_ACTIONS],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        action: true,
        createdAt: true,
        ip: true,
        metadata: true,
      },
    }),
  ]);

  const normalizedUser = normalizeTwoFactorState(user);

  return NextResponse.json({
    ok: true,
    profile: {
      name: normalizedUser.name,
      email: normalizedUser.email,
      emailVerified: normalizedUser.emailVerified,
      createdAt: normalizedUser.createdAt,
      lastLoginAt: normalizedUser.lastLoginAt,
      lastLoginIp: normalizedUser.lastLoginIp,
      twoFactorEnabled: normalizedUser.twoFactorEnabled,
      twoFactorEmailEnabled: normalizedUser.twoFactorEmailEnabled,
      twoFactorTotpEnabled: normalizedUser.twoFactorTotpEnabled,
      hasPassword: Boolean(normalizedUser.passwordHash),
      recoveryCodesRemaining,
      recentSecurityEvents,
    },
  });
}

async function handleProfileUpdate(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`profile:${userId}`, { limit: 10, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { name?: string };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  const name = (body.name ?? "").trim();
  if (name.length > 80) {
    return jsonBadRequest("Isim cok uzun.", "NAME_TOO_LONG");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { name: name || null },
  });

  await logAuditEvent({
    userId,
    action: "PROFILE_UPDATED",
    ip: clientId,
    userAgent,
    metadata: { fields: ["name"] },
  });

  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  return handleProfileUpdate(req);
}

export async function PUT(req: Request) {
  return handleProfileUpdate(req);
}
