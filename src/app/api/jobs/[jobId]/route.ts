import { NextRequest, NextResponse } from 'next/server';
import { redis } from '@/lib/redis';
import { auth } from "@/auth";
import { readEnrichmentProgress } from "@/lib/queue/enrichment-progress";
import { readWideSearchProgress } from "@/lib/queue/wide-search-progress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
    request: NextRequest,
    props: { params: Promise<{ jobId: string }> }
) {
    const session = await auth();
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = await props.params;
    const { jobId } = params;

    try {
        const owner = await redis.get(`job:${jobId}:userId`);
        if (owner && owner !== session.user.id) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        if (!owner && process.env.NODE_ENV === "production") {
            return NextResponse.json({ error: "Job not found" }, { status: 404 });
        }

        const [status, result, error, enrichmentProgress, wideSearchProgress] = await Promise.all([
            redis.get(`job:${jobId}:status`),
            redis.get(`job:${jobId}:result`),
            redis.get(`job:${jobId}:error`),
            readEnrichmentProgress(jobId),
            readWideSearchProgress(jobId),
        ]);
        const progress = wideSearchProgress || enrichmentProgress;

        if (!status && !progress) {
            return NextResponse.json(
                { jobId, status: "missing", result: null, error: "Job not found" },
                { status: 200 }
            );
        }

        const resolvedStatus = status || (progress ? "processing" : "missing");

        if (resolvedStatus === "completed") {
            console.log(`[API] Job ${jobId} completed. Result length: ${(result ? JSON.stringify(result).length : 0)}`);
        }

        let parsedResult: any = null;
        if (result) {
            try {
                parsedResult = JSON.parse(result);
            } catch {
                parsedResult = null;
            }
        }

        if (!parsedResult && progress) {
            parsedResult = {
                kind: (progress as any)?.kind === "wide_search" ? "WIDE_SEARCH_PROGRESS" : "ENRICHMENT_PROGRESS",
                progress,
            };
        }

        return NextResponse.json({
            jobId,
            status: resolvedStatus,
            result: parsedResult,
            error: error || null,
            progress: progress || undefined,
        });
    } catch (err: any) {
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
