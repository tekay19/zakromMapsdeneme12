import { NextResponse } from "next/server";

import { jsonRateLimited } from "@/lib/api/responses";
import { rateLimit } from "@/lib/auth/rate-limit";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { buildSyncVersion } from "@/lib/panel-sync";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const admin = await requireAdmin();
    const { allowed, retryAfter } = await rateLimit(`panel-sync:admin-users:${admin.userId}`, {
      limit: 90,
      windowMs: 60_000,
    });
    if (!allowed) {
      return jsonRateLimited("Cok fazla yenileme istegi.", retryAfter);
    }

    const [userAggregate, searchHistoryAggregate, apiKeyAggregate] = await Promise.all([
      prisma.user.aggregate({
        _count: { _all: true },
        _max: { updatedAt: true, createdAt: true },
      }),
      prisma.searchHistory.aggregate({
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      prisma.apiKey.aggregate({
        _count: { _all: true },
        _max: { updatedAt: true, createdAt: true },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      version: buildSyncVersion([
        userAggregate._count._all,
        userAggregate._max.updatedAt,
        userAggregate._max.createdAt,
        searchHistoryAggregate._count._all,
        searchHistoryAggregate._max.createdAt,
        apiKeyAggregate._count._all,
        apiKeyAggregate._max.updatedAt,
        apiKeyAggregate._max.createdAt,
      ]),
      polledAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[Admin Sync][users] unexpected error", error);
    return adminErrorResponse(error);
  }
}
