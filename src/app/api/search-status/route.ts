import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonError } from "@/lib/api/responses";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonError({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Unauthorized",
      extra: {
        status: "failed",
        data: null,
        nextPageToken: undefined,
      },
    });
  }

  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    return jsonError({
      status: 400,
      code: "JOB_ID_REQUIRED",
      message: "jobId is required",
      extra: {
        status: "failed",
        data: null,
        nextPageToken: undefined,
      },
    });
  }

  try {
    const owner = await redis.get(`job:${jobId}:userId`);
    if (owner && owner !== session.user.id) {
      return jsonError({
        status: 403,
        code: "FORBIDDEN",
        message: "Forbidden",
        extra: {
          status: "failed",
          data: null,
          nextPageToken: undefined,
        },
      });
    }

    if (!owner && process.env.NODE_ENV === "production") {
      return jsonError({
        status: 404,
        code: "JOB_NOT_FOUND",
        message: "Job not found",
        extra: {
          status: "missing",
          data: null,
          nextPageToken: undefined,
        },
      });
    }

    const [statusRaw, resultRaw, errorRaw] = await Promise.all([
      redis.get(`job:${jobId}:status`),
      redis.get(`job:${jobId}:result`),
      redis.get(`job:${jobId}:error`),
    ]);

    if (!statusRaw) {
      return jsonError({
        status: 200,
        code: "JOB_NOT_FOUND",
        message: "Job not found",
        extra: {
          status: "missing",
          data: null,
          nextPageToken: undefined,
        },
      });
    }

    let parsedResult: any = null;
    if (resultRaw) {
      try {
        parsedResult = JSON.parse(resultRaw);
      } catch {
        parsedResult = null;
      }
    }

    const data = parsedResult?.places || null;
    const nextPageToken = parsedResult?.nextPageToken;
    const isFailure = statusRaw === "failed";
    const message = errorRaw || (isFailure ? "Job failed" : null);

    return NextResponse.json({
      ok: !isFailure,
      ...(isFailure
        ? {
            code: "JOB_FAILED",
            message,
          }
        : {}),
      status: statusRaw,
      data,
      nextPageToken,
      error: isFailure ? message : errorRaw || null,
      effectiveSource: parsedResult?.effectiveSource,
      chargedCredits: parsedResult?.chargedCredits,
    });
  } catch {
    return jsonError({
      status: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
      extra: {
        status: "failed",
        data: null,
        nextPageToken: undefined,
      },
    });
  }
}
