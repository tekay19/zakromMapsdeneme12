import { NextResponse } from "next/server";

import { jsonNotFound, jsonRateLimited } from "@/lib/api/responses";
import { rateLimit } from "@/lib/auth/rate-limit";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { buildSyncVersion } from "@/lib/panel-sync";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id: userId } = await params;

    const { allowed, retryAfter } = await rateLimit(`panel-sync:admin-user-detail:${admin.userId}:${userId}`, {
      limit: 90,
      windowMs: 60_000,
    });
    if (!allowed) {
      return jsonRateLimited("Cok fazla yenileme istegi.", retryAfter);
    }

    const [user, creditAggregate, searchHistoryAggregate, apiKeyAggregate, auditAggregate] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          updatedAt: true,
          role: true,
          banned: true,
          credits: true,
          subscriptionTier: true,
          sessionNonce: true,
          jwtValidFrom: true,
        },
      }),
      prisma.creditTransaction.aggregate({
        where: { userId },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      prisma.searchHistory.aggregate({
        where: { userId },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      prisma.apiKey.aggregate({
        where: { userId },
        _count: { _all: true },
        _max: { updatedAt: true, createdAt: true },
      }),
      prisma.auditLog.aggregate({
        where: {
          OR: [{ actorUserId: userId }, { targetId: userId }],
        },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
    ]);

    if (!user) {
      return jsonNotFound("Kullanici bulunamadi.", "USER_NOT_FOUND");
    }

    return NextResponse.json({
      ok: true,
      version: buildSyncVersion([
        user.id,
        user.updatedAt,
        user.role,
        user.banned,
        user.credits,
        user.subscriptionTier,
        user.sessionNonce,
        user.jwtValidFrom,
        creditAggregate._count._all,
        creditAggregate._max.createdAt,
        searchHistoryAggregate._count._all,
        searchHistoryAggregate._max.createdAt,
        apiKeyAggregate._count._all,
        apiKeyAggregate._max.updatedAt,
        apiKeyAggregate._max.createdAt,
        auditAggregate._count._all,
        auditAggregate._max.createdAt,
      ]),
      polledAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[Admin Sync][user-detail] unexpected error", error);
    return adminErrorResponse(error);
  }
}
