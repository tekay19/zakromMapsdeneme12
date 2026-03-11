import { NextRequest, NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ status: "failed", data: null, nextPageToken: undefined, error: "Unauthorized" }, { status: 401 });
  }

  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json({ status: "failed", data: null, nextPageToken: undefined, error: "jobId is required" }, { status: 400 });
  }

  try {
    const owner = await redis.get(`job:${jobId}:userId`);
    if (owner && owner !== session.user.id) {
      return NextResponse.json({ status: "failed", data: null, nextPageToken: undefined, error: "Forbidden" }, { status: 403 });
    }
    if (!owner && process.env.NODE_ENV === "production") {
      return NextResponse.json({ status: "missing", data: null, nextPageToken: undefined, error: "Job not found" }, { status: 404 });
    }

    const [statusRaw, resultRaw, errorRaw] = await Promise.all([
      redis.get(`job:${jobId}:status`),
      redis.get(`job:${jobId}:result`),
      redis.get(`job:${jobId}:error`),
    ]);

    if (!statusRaw) {
      return NextResponse.json({
        status: "missing",
        data: null,
        nextPageToken: undefined,
        error: "Job not found",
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
    return NextResponse.json({
      status: statusRaw,
      data,
      nextPageToken,
      error: errorRaw || null,
      effectiveSource: parsedResult?.effectiveSource,
      chargedCredits: parsedResult?.chargedCredits,
    });
  } catch {
    return NextResponse.json({ status: "failed", data: null, nextPageToken: undefined, error: "Internal server error" }, { status: 500 });
  }
}
