import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveSubscriptionTier } from "@/lib/plans";
import { CREDIT_COSTS, CREDIT_COSTS_BY_TIER } from "@/lib/constants/pricing";
import { addBatchSearchJob } from "@/lib/queue/search-queue";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { redis } from "@/lib/redis";
import {
  computeWideDiscoveryCanaryBucket,
  resolveWideDiscoveryCanaryPercent,
} from "@/lib/search/wide-discovery-canary";
import { jsonBadRequest, jsonError, jsonUnauthorized } from "@/lib/api/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({
  city: z.string().trim().min(2).max(120),
  keyword: z.string().trim().min(2).max(100),
  variants: z.array(z.string().trim().min(2).max(80)).max(3).optional(),
  source: z.enum(["default", "explore"]).optional().default("explore"),
  flags: z
    .object({
      useMapScraper: z.boolean().optional(),
    })
    .optional(),
  geoContext: z.object({
    countryCode: z.string().trim().length(2),
    stateCode: z.string().trim().min(1).max(12),
    cityName: z.string().trim().min(1).max(100).optional(),
  }),
});

function parseAllowedTiers() {
  const raw = (process.env.WIDE_DISCOVERY_ALLOWED_TIERS || "PRO,BUSINESS")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  return new Set(raw);
}

function resolveCreditCapByTier(tier: "FREE" | "STARTER" | "PRO" | "BUSINESS") {
  if (tier === "BUSINESS") {
    return Math.max(1, Number(process.env.WIDE_DISCOVERY_CREDIT_CAP_BUSINESS || 100));
  }
  if (tier === "PRO") {
    return Math.max(1, Number(process.env.WIDE_DISCOVERY_CREDIT_CAP_PRO || 72));
  }
  return Math.max(1, Number(process.env.WIDE_DISCOVERY_CREDIT_CAP_DEFAULT || 60));
}

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return jsonUnauthorized();
  }

  if (process.env.WIDE_DISCOVERY_ENABLED !== "true") {
    return jsonError({
      status: 403,
      code: "WIDE_DISCOVERY_DISABLED",
      message: "Genis kesif su an kapali.",
    });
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

  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user) {
    return jsonError({ status: 404, code: "USER_NOT_FOUND", message: "Kullanici bulunamadi." });
  }

  const tier = resolveSubscriptionTier(user.subscriptionTier);
  const allowedTiers = parseAllowedTiers();
  if (!allowedTiers.has(tier)) {
    return jsonError({
      status: 403,
      code: "WIDE_DISCOVERY_PLAN_REQUIRED",
      message: "Genis kesif yalnizca PRO ve BUSINESS planinda kullanilabilir.",
    });
  }

  const canaryPercent = resolveWideDiscoveryCanaryPercent(process.env.WIDE_DISCOVERY_CANARY_PERCENT);
  const bucket = computeWideDiscoveryCanaryBucket(session.user.id);
  if (bucket >= canaryPercent) {
    return jsonError({
      status: 403,
      code: "WIDE_DISCOVERY_CANARY_BLOCK",
      message: "Genis kesif canary asamasinda. Simdilik standart aramaya gecildi.",
    });
  }

  const searchCost = Number((CREDIT_COSTS_BY_TIER as any)?.SEARCH?.[tier] ?? CREDIT_COSTS.SEARCH);
  const minCredits = Number.isFinite(searchCost) && searchCost > 0 ? Math.floor(searchCost) : CREDIT_COSTS.SEARCH;
  if ((user.credits || 0) < minCredits) {
    return jsonError({
      status: 400,
      code: "INSUFFICIENT_CREDITS",
      message: `Genis kesif icin en az ${minCredits} kredi gerekiyor.`,
    });
  }

  const payload = parsed.data;
  const maxDistricts = Math.max(1, Number(process.env.WIDE_DISCOVERY_MAX_DISTRICTS || 8));
  const targetUnique = Math.max(1, Number(process.env.WIDE_DISCOVERY_TARGET_UNIQUE || 250));
  const creditCap = resolveCreditCapByTier(tier);

  try {
    await assertWorkerOnline();

    const jobId = await addBatchSearchJob({
      userId: session.user.id,
      city: payload.city,
      keyword: payload.keyword,
      variants: payload.variants || [],
      source: payload.source || "explore",
      flags: payload.flags || {},
      geoContext: {
        countryCode: payload.geoContext.countryCode.toUpperCase(),
        stateCode: payload.geoContext.stateCode,
        cityName: payload.geoContext.cityName,
      },
      batchConfig: {
        maxDistricts,
        targetUnique,
        creditCap,
        maxVariants: 3,
      },
    });

    await Promise.all([
      redis.set(`job:${jobId}:status`, "pending", "EX", 3600),
      redis.set(`job:${jobId}:userId`, session.user.id, "EX", 3600),
    ]);

    return NextResponse.json({
      ok: true,
      mode: "job",
      jobId,
      batchConfig: {
        maxDistricts,
        targetUnique,
        creditCap,
        maxVariants: 3,
      },
      message: "Genis kesif kuyruga alindi.",
    });
  } catch (error: any) {
    return jsonError({
      status: 500,
      code: "WIDE_DISCOVERY_BATCH_START_FAILED",
      message: error?.message || "Batch arama baslatilamadi.",
    });
  }
}
