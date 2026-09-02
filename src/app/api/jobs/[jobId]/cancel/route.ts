import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonConflict, jsonForbidden, jsonUnauthorized } from "@/lib/api/responses";
import { getCreditCost } from "@/lib/constants/pricing";
import { prisma } from "@/lib/prisma";
import { claimCancelledTargetRefunds, readEnrichmentProgress } from "@/lib/queue/enrichment-progress";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  // Workers check this flag before starting a target, so queued work stops here.
  await redis.set(`job:${jobId}:status`, "cancelled", "EX", 3600);

  const progress = await readEnrichmentProgress(jobId);

  // Refund exactly the targets nobody finalized yet. Failed/skipped targets were already
  // refunded one by one by the worker, and the shared per-target claim keeps both sides
  // from paying twice for the same place.
  const refundedTargets = owner ? await claimCancelledTargetRefunds(jobId) : [];
  const refundedPlaces = refundedTargets.length;
  const refundAmount = refundedPlaces * getCreditCost("UNLOCK_CONTACT");

  if (refundAmount > 0 && owner) {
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
            placeIds: refundedTargets,
            reason: "user_cancelled",
          },
        },
      });
    });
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
