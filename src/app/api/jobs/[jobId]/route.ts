import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonError } from "@/lib/api/responses";
import { redis } from "@/lib/redis";
import { readEnrichmentProgress } from "@/lib/queue/enrichment-progress";
import { readWideSearchProgress } from "@/lib/queue/wide-search-progress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  props: { params: Promise<{ jobId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Unauthorized",
    });
  }

  const params = await props.params;
  const { jobId } = params;

  try {
    const owner = await redis.get(`job:${jobId}:userId`);
    if (owner && owner !== session.user.id) {
      return jsonError({
        status: 403,
        code: "FORBIDDEN",
        message: "Forbidden",
      });
    }
    if (!owner && process.env.NODE_ENV === "production") {
      return jsonError({
        status: 404,
        code: "JOB_NOT_FOUND",
        message: "Job not found",
      });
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
      return NextResponse.json({
        ok: false,
        code: "JOB_NOT_FOUND",
        message: "Job not found",
        error: "Job not found",
        jobId,
        status: "missing",
        result: null,
      });
    }

    const resolvedStatus = status || (progress ? "processing" : "missing");

    if (resolvedStatus === "completed") {
      console.log(`[API] Job ${jobId} completed. Result length: ${result ? JSON.stringify(result).length : 0}`);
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

    const isErrorState = resolvedStatus === "failed" || resolvedStatus === "missing";
    const errorMessage =
      resolvedStatus === "missing" ? "Job not found" : error || (resolvedStatus === "failed" ? "Job failed" : null);

    return NextResponse.json({
      ok: !isErrorState,
      ...(isErrorState
        ? {
            code: resolvedStatus === "missing" ? "JOB_NOT_FOUND" : "JOB_FAILED",
            message: errorMessage,
          }
        : {}),
      jobId,
      status: resolvedStatus,
      result: parsedResult,
      error: errorMessage,
      progress: progress || undefined,
    });
  } catch {
    return jsonError({
      status: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    });
  }
}
