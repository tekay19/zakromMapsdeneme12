import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonConflict, jsonForbidden, jsonUnauthorized } from "@/lib/api/responses";
import { prisma } from "@/lib/prisma";
import { readEnrichmentProgress } from "@/lib/queue/enrichment-progress";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REFUND_COST_PER_PLACE = 5;

export async function POST(
  _request: NextRequest,
  props: { params: Promise<{ jobId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  const params = await props.params;
  const { jobId } = params;

  const owner = await redis.get(`job:${jobId}:userId`);
  if (owner && owner !== session.user.id) {
    return jsonForbidden();
  }

  const status = await redis.get(`job:${jobId}:status`);
  if (status === "completed" || status === "failed" || status === "cancelled") {
    return jsonConflict("Job is already completed or cancelled.", "JOB_ALREADY_FINALIZED");
  }

  await redis.set(`job:${jobId}:status`, "cancelled", "EX", 3600);

  const progress = await readEnrichmentProgress(jobId);
  let refundAmount = 0;
  let refundedPlaces = 0;

  if (progress && progress.totalTargets > 0) {
    const remaining = Math.max(0, progress.totalTargets - progress.processed);
    const failedOrSkipped = progress.failed + progress.skipped;
    refundedPlaces = remaining + failedOrSkipped;
    refundAmount = refundedPlaces * REFUND_COST_PER_PLACE;

    if (refundAmount > 0 && owner) {
      const refundKey = `job:${jobId}:refunded`;
      const claimed = await redis.set(refundKey, String(refundAmount), "EX", 3600, "NX");
      if (claimed === "OK") {
        await prisma.$transaction(async (tx: any) => {
          await tx.user.update({
            where: { id: owner },
            data: { credits: { increment: refundAmount } },
          });

          await tx.creditTransaction.create({
            data: {
              userId: owner,
              amount: refundAmount,
              type: "EMAIL_UNLOCK_REFUND",
              description: `Iptal edilen is icin ${refundedPlaces} site iadesi`,
              metadata: {
                jobId,
                refundAmount,
                refundedPlaces,
                reason: "user_cancelled",
              },
            },
          });
        });
      }
    }
  }

  await redis
    .publish(
      `enrich:progress:${jobId}`,
      JSON.stringify({
        type: "enrichment_cancelled",
        refundAmount,
        refundedPlaces,
        progress,
      })
    )
    .catch(() => {});

  return NextResponse.json({
    ok: true,
    cancelled: true,
    refundAmount,
    refundedPlaces,
  });
}
