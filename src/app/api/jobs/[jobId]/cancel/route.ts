import { NextRequest, NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { auth } from "@/auth";
import { readEnrichmentProgress, issueEnrichmentRefund, readEnrichmentOwner } from "@/lib/queue/enrichment-progress";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REFUND_COST_PER_PLACE = 5;

export async function POST(
    request: NextRequest,
    props: { params: Promise<{ jobId: string }> }
) {
    const session = await auth();
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = await props.params;
    const { jobId } = params;

    const owner = await redis.get(`job:${jobId}:userId`);
    if (owner && owner !== session.user.id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const status = await redis.get(`job:${jobId}:status`);
    if (status === "completed" || status === "failed" || status === "cancelled") {
        return NextResponse.json({ ok: false, error: "İş zaten tamamlanmış veya iptal edilmiş." });
    }

    // Mark as cancelled
    await redis.set(`job:${jobId}:status`, "cancelled", "EX", 3600);

    // Calculate refund for remaining unprocessed targets
    const progress = await readEnrichmentProgress(jobId);
    let refundAmount = 0;
    let refundedPlaces = 0;

    if (progress && progress.totalTargets > 0) {
        const remaining = Math.max(0, progress.totalTargets - progress.processed);
        // Also refund already-failed/skipped
        const failedOrSkipped = progress.failed + progress.skipped;
        refundedPlaces = remaining + failedOrSkipped;
        refundAmount = refundedPlaces * REFUND_COST_PER_PLACE;

        if (refundAmount > 0 && owner) {
            // Prevent double-refund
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
                            description: `İptal edilen iş için ${refundedPlaces} site iadesi`,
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

    // Notify SSE listeners about cancellation
    await redis.publish(
        `enrich:progress:${jobId}`,
        JSON.stringify({
            type: "enrichment_cancelled",
            refundAmount,
            refundedPlaces,
            progress,
        })
    ).catch(() => { });

    return NextResponse.json({
        ok: true,
        cancelled: true,
        refundAmount,
        refundedPlaces,
    });
}
