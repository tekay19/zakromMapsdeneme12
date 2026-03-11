import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { searchPlaces } from "@/app/actions/search-places";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  city: z.string().trim().min(2).max(100),
  keyword: z.string().trim().min(2).max(100),
  pageToken: z.string().trim().optional(),
  deepSearch: z.boolean().optional().default(false),
  source: z.enum(["default", "explore"]).optional(),
  flags: z
    .object({
      useMapScraper: z.boolean().optional(),
    })
    .optional(),
});

function resolveDashboardSearchErrorStatus(error: any) {
  const explicitStatus = Number(error?.statusCode);
  if (Number.isFinite(explicitStatus) && explicitStatus >= 400) {
    return explicitStatus;
  }

  const message = String(error?.message || "").toLowerCase();
  if (
    message.includes("çok fazla istek") ||
    message.includes("google places arama limiti") ||
    message.includes("kota") ||
    message.includes("rate limit")
  ) {
    return 429;
  }

  return 500;
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid payload" },
      { status: 400 }
    );
  }

  try {
    const { city, keyword, pageToken, deepSearch, source, flags } = parsed.data;
    const defaultSource = process.env.DASHBOARD_SEARCH_SOURCE_DEFAULT === "explore" ? "explore" : "default";
    const incomingSource = source || defaultSource;
    const allowExplorePagination = process.env.ALLOW_EXPLORE_PAGINATION === "true";
    const sourceForRequest =
      pageToken && incomingSource === "explore" && !allowExplorePagination ? "default" : incomingSource;
    const result = await searchPlaces(
      city,
      keyword,
      pageToken,
      deepSearch,
      sourceForRequest,
      flags || {}
    );

    if (!result?.success) {
      return NextResponse.json(
        { ok: false, error: "Search failed" },
        { status: 500 }
      );
    }

    if (result.jobId) {
      return NextResponse.json({
        ok: true,
        mode: "job",
        jobId: result.jobId,
        message: result.message || null,
      });
    }

    return NextResponse.json({
      ok: true,
      mode: "data",
      data: result.data || [],
      nextPageToken: result.nextPageToken,
      effectiveSource: result.effectiveSource,
      chargedCredits: result.chargedCredits,
      historyId: result.historyId,
      reportId: result.reportId,
      credits: result.credits,
    });
  } catch (error: any) {
    const status = resolveDashboardSearchErrorStatus(error);
    const retryAfterSec =
      typeof error?.retryAfterSec === "number" && Number.isFinite(error.retryAfterSec)
        ? Math.max(1, Math.floor(error.retryAfterSec))
        : undefined;

    return NextResponse.json(
      { ok: false, error: error?.message || "Search failed" },
      {
        status,
        headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined,
      }
    );
  }
}
