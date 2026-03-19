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
    const admin = await requireAdmin("manage_refunds");
    const { allowed, retryAfter } = await rateLimit(`panel-sync:admin-refunds:${admin.userId}`, {
      limit: 90,
      windowMs: 60_000,
    });
    if (!allowed) {
      return jsonRateLimited("Cok fazla yenileme istegi.", retryAfter);
    }

    const [paymentAggregate, refundRequestAggregate, refundRecordAggregate] = await Promise.all([
      prisma.paymentRecord.aggregate({
        _count: { _all: true },
        _max: { updatedAt: true, createdAt: true },
      }),
      prisma.refundRequest.aggregate({
        _count: { _all: true },
        _max: { updatedAt: true, createdAt: true },
      }),
      prisma.refundRecord.aggregate({
        _count: { _all: true },
        _max: { updatedAt: true, createdAt: true },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      version: buildSyncVersion([
        paymentAggregate._count._all,
        paymentAggregate._max.updatedAt,
        paymentAggregate._max.createdAt,
        refundRequestAggregate._count._all,
        refundRequestAggregate._max.updatedAt,
        refundRequestAggregate._max.createdAt,
        refundRecordAggregate._count._all,
        refundRecordAggregate._max.updatedAt,
        refundRecordAggregate._max.createdAt,
      ]),
      polledAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[Admin Sync][refunds] unexpected error", error);
    return adminErrorResponse(error);
  }
}
