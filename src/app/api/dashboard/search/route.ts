import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { searchPlaces } from "@/app/actions/search-places";
import { jsonBadRequest, jsonError, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  city: z.string().trim().min(2).max(160),
  keyword: z.string().trim().min(2).max(100),
  pageToken: z.string().trim().optional(),
  deepSearch: z.boolean().optional().default(false),
  source: z.enum(["default", "explore"]).optional(),
  geoContext: z
    .object({
      countryCode: z.string().trim().length(2),
      stateCode: z.string().trim().min(1).max(12).optional(),
      cityName: z.string().trim().min(1).max(100).optional(),
    })
    .optional(),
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
    message.includes("cok fazla istek") ||
    message.includes("google places arama limiti") ||
    message.includes("kota") ||
    message.includes("rate limit")
  ) {
    return 429;
  }

  if (message.includes("yetersiz bakiye") || message.includes("kredi gerekiyor")) {
    return 402;
  }

  return 500;
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonBadRequest("Invalid JSON body", "INVALID_BODY");
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonBadRequest(parsed.error.issues[0]?.message || "Invalid payload", "INVALID_PAYLOAD");
  }

  try {
    const { city, keyword, pageToken, deepSearch, source, geoContext, flags } = parsed.data;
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
      {
        ...(flags || {}),
        geoContext,
      }
    );

    if (!result?.success) {
      return jsonError({ status: 500, code: "SEARCH_FAILED", message: "Search failed" });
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

    return jsonError({
      status,
      code: status === 429 ? "RATE_LIMITED" : "SEARCH_FAILED",
      message: error?.message || "Search failed",
      headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined,
    });
  }
}
