import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonError, jsonForbidden, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { rateLimit } from "@/lib/auth/rate-limit";
import { normalizeTwoFactorState } from "@/lib/auth/two-factor";
import { buildSyncVersion } from "@/lib/panel-sync";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) {
      return jsonUnauthorized("Oturum acmaniz gerekiyor.");
    }

    const { allowed, retryAfter } = await rateLimit(`panel-sync:dashboard:${userId}`, {
      limit: 90,
      windowMs: 60_000,
    });
    if (!allowed) {
      return jsonRateLimited("Cok fazla yenileme istegi.", retryAfter);
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        updatedAt: true,
        banned: true,
        credits: true,
        subscriptionTier: true,
        twoFactorEnabled: true,
        twoFactorEmailEnabled: true,
        twoFactorTotpEnabled: true,
        sessionNonce: true,
        jwtValidFrom: true,
      },
    });

    if (!user) {
      return jsonUnauthorized("Kullanici bulunamadi.");
    }

    if (user.banned) {
      return jsonForbidden("Hesabiniz askiya alinmistir.", "BANNED");
    }

    const normalizedUser = normalizeTwoFactorState(user);

    const [paymentAggregate, refundRequestAggregate, refundRecordAggregate, securityAuditAggregate, recoveryCodeCount] =
      await Promise.all([
        prisma.paymentRecord.aggregate({
          where: { userId },
          _count: { _all: true },
          _max: { updatedAt: true, createdAt: true },
        }),
        prisma.refundRequest.aggregate({
          where: { userId },
          _count: { _all: true },
          _max: { updatedAt: true, createdAt: true },
        }),
        prisma.refundRecord.aggregate({
          where: {
            paymentRecord: {
              is: {
                userId,
              },
            },
          },
          _count: { _all: true },
          _max: { updatedAt: true, createdAt: true },
        }),
        prisma.auditLog.aggregate({
          where: {
            actorUserId: userId,
            action: {
              in: [...SECURITY_EVENT_ACTIONS],
            },
          },
          _count: { _all: true },
          _max: { createdAt: true },
        }),
        prisma.twoFactorRecoveryCode.count({
          where: {
            userId,
            usedAt: null,
          },
        }),
      ]);

    const version = buildSyncVersion([
      normalizedUser.id,
      normalizedUser.updatedAt,
      normalizedUser.sessionNonce,
      normalizedUser.jwtValidFrom,
      normalizedUser.credits,
      normalizedUser.subscriptionTier,
      normalizedUser.twoFactorEnabled,
      normalizedUser.twoFactorEmailEnabled,
      normalizedUser.twoFactorTotpEnabled,
      paymentAggregate._count._all,
      paymentAggregate._max.updatedAt,
      paymentAggregate._max.createdAt,
      refundRequestAggregate._count._all,
      refundRequestAggregate._max.updatedAt,
      refundRequestAggregate._max.createdAt,
      refundRecordAggregate._count._all,
      refundRecordAggregate._max.updatedAt,
      refundRecordAggregate._max.createdAt,
      securityAuditAggregate._count._all,
      securityAuditAggregate._max.createdAt,
      recoveryCodeCount,
    ]);

    return NextResponse.json({
      ok: true,
      version,
      polledAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[Dashboard Sync] unexpected error", error);
    return jsonError({
      status: 500,
      code: "PANEL_SYNC_FAILED",
      message: "Panel senkronizasyonu su anda tamamlanamadi.",
    });
  }
}
