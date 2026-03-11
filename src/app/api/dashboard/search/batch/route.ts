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
    .map((v) => v.trim().toUpperCase())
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
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  if (process.env.WIDE_DISCOVERY_ENABLED !== "true") {
    return NextResponse.json(
      { ok: false, error: "Geniş keşif şu an kapalı." },
      { status: 403 }
    );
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

  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user) {
    return NextResponse.json({ ok: false, error: "Kullanıcı bulunamadı." }, { status: 404 });
  }

  const tier = resolveSubscriptionTier(user.subscriptionTier);
  const allowedTiers = parseAllowedTiers();
  if (!allowedTiers.has(tier)) {
    return NextResponse.json(
      { ok: false, error: "Geniş keşif yalnızca PRO ve BUSINESS planında kullanılabilir." },
      { status: 403 }
    );
  }

  const canaryPercent = resolveWideDiscoveryCanaryPercent(process.env.WIDE_DISCOVERY_CANARY_PERCENT);
  const bucket = computeWideDiscoveryCanaryBucket(session.user.id);
  if (bucket >= canaryPercent) {
    return NextResponse.json(
      {
        ok: false,
        code: "WIDE_DISCOVERY_CANARY_BLOCK",
        error: "Geniş keşif canary aşamasında. Şimdilik standart aramaya geçildi.",
      },
      { status: 403 }
    );
  }

  const searchCost = Number((CREDIT_COSTS_BY_TIER as any)?.SEARCH?.[tier] ?? CREDIT_COSTS.SEARCH);
  const minCredits = Number.isFinite(searchCost) && searchCost > 0 ? Math.floor(searchCost) : CREDIT_COSTS.SEARCH;
  if ((user.credits || 0) < minCredits) {
    return NextResponse.json(
      { ok: false, error: `Geniş keşif için en az ${minCredits} kredi gerekiyor.` },
      { status: 400 }
    );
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
      message: "Geniş keşif kuyruğa alındı.",
    });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, code: "WIDE_DISCOVERY_BATCH_START_FAILED", error: error?.message || "Batch arama başlatılamadı." },
      { status: 500 }
    );
  }
}
