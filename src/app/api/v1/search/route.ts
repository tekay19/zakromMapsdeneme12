import { NextRequest, NextResponse } from "next/server";
import { getPrismaForRole, prisma } from "@/lib/prisma";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { searchPlacesInternal } from "@/app/actions/search-places";
import { createHash } from "crypto";
import { z } from "zod";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getRequestMeta } from "@/lib/auth/request-meta";
import { buildGlobalSearchCacheKey, normalizeSearchInput } from "@/lib/search/cache-key";
import { redis } from "@/lib/redis";
import { findActiveApiKeyByToken, hashApiKey } from "@/lib/auth/api-key";
import { withTenantTransaction } from "@/lib/db/tenant-context";
import { logAuditEvent } from "@/lib/auth/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const publicApiPrisma = getPrismaForRole("public_api");

function isStrictPublicApiRole() {
  return process.env.PUBLIC_API_DB_ROLE_STRICT === "true";
}

function resolvePublicApiTenantClient() {
  return isStrictPublicApiRole() ? publicApiPrisma : prisma;
}

const BodySchema = z.object({
  city: z.string().trim().min(2).max(100),
  keyword: z.string().trim().min(2).max(100),
  deepSearch: z.boolean().optional().default(false),
  pageToken: z.string().trim().max(512).optional(),
});

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

type IdempotencyCacheEntry = {
  state: "processing" | "done";
  payloadHash: string;
  statusCode?: number;
  response?: unknown;
  createdAtMs: number;
};

function resolveApiScopeRequired() {
  return (process.env.API_V1_REQUIRED_SCOPE || "search:read").trim().toLowerCase();
}

function isApiScopeEnforced() {
  return process.env.API_V1_KEY_SCOPE_ENFORCED !== "false";
}

function isIdempotencyRequired() {
  return process.env.API_V1_REQUIRE_IDEMPOTENCY !== "false";
}

function buildIdempotencyPayloadHash(args: {
  userId: string;
  city: string;
  keyword: string;
  deepSearch: boolean;
  pageToken?: string;
}) {
  return hashToken(
    JSON.stringify({
      userId: args.userId,
      city: normalizeSearchInput(args.city),
      keyword: normalizeSearchInput(args.keyword),
      deepSearch: Boolean(args.deepSearch),
      pageToken: args.pageToken || null,
    })
  );
}

function buildIdempotencyKey(userId: string, idempotencyKey: string) {
  return `idem:api:v1:search:${userId}:${idempotencyKey}`;
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return NextResponse.json(
      { ok: false, code: "MISSING_AUTHORIZATION", message: "Missing Authorization: Bearer <apiKey>" },
      { status: 401 }
    );
  }

  const apiKey = match[1].trim();
  if (!apiKey) {
    return NextResponse.json({ ok: false, code: "INVALID_API_KEY", message: "Invalid API key" }, { status: 401 });
  }

  const idempotencyKeyRaw = (req.headers.get("Idempotency-Key") || "").trim();
  if (isIdempotencyRequired() && !idempotencyKeyRaw) {
    return NextResponse.json(
      { ok: false, code: "MISSING_IDEMPOTENCY_KEY", message: "Idempotency-Key header is required." },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
  }

  const now = new Date();
  let apiKeyRecord = await findActiveApiKeyByToken(apiKey, { client: publicApiPrisma });
  if (!apiKeyRecord) {
    // Legacy fallback during migration rollout.
    const legacyUser = await publicApiPrisma.user.findFirst({
      where: { apiKeyHash: hashApiKey(apiKey) },
      select: { id: true, subscriptionTier: true, credits: true, banned: true },
    });
    if (!legacyUser) {
      return NextResponse.json({ ok: false, code: "API_KEY_REVOKED", message: "Unauthorized" }, { status: 401 });
    }
    apiKeyRecord = {
      id: "legacy",
      userId: legacyUser.id,
      fingerprint: apiKey.slice(-6),
      scopes: ["search:read"],
      rateLimitPerMin: Number(process.env.API_KEY_DEFAULT_RPM || 1000),
      expiresAt: new Date(now.getTime() + 3650 * 24 * 60 * 60 * 1000),
      revokedAt: null,
      user: legacyUser,
    };
  }

  // A banned account must lose API access immediately, whichever credential path matched.
  if (apiKeyRecord.user.banned) {
    return NextResponse.json({ ok: false, code: "USER_BANNED", message: "Account suspended." }, { status: 403 });
  }

  const requiredScope = resolveApiScopeRequired();
  if (isApiScopeEnforced()) {
    const scopes = (apiKeyRecord.scopes || []).map((scope) => scope.toLowerCase());
    if (!scopes.includes(requiredScope)) {
      return NextResponse.json(
        { ok: false, code: "API_KEY_SCOPE_FORBIDDEN", message: `Missing required scope: ${requiredScope}` },
        { status: 403 }
      );
    }
  }

  if (apiKeyRecord.revokedAt) {
    return NextResponse.json(
      { ok: false, code: "API_KEY_REVOKED", message: "API key revoked." },
      { status: 403 }
    );
  }
  if (apiKeyRecord.expiresAt <= now) {
    return NextResponse.json(
      { ok: false, code: "API_KEY_EXPIRED", message: "API key expired." },
      { status: 403 }
    );
  }

  const user = apiKeyRecord.user;
  const tier = resolveSubscriptionTier(user.subscriptionTier);
  const plan = PLANS[tier] || PLANS.FREE;
  if (!plan.features.apiAccess) {
    return NextResponse.json({ ok: false, message: "API access requires Business plan" }, { status: 403 });
  }

  // Rate-limit API usage to avoid burst abuse even on paid tiers.
  // Credits + Google daily budget are the main safety nets; this is an additional guard.
  const apiRpm = Math.max(
    1,
    Number(apiKeyRecord.rateLimitPerMin || process.env.API_V1_SEARCH_RPM || 120)
  );
  const rl = await rateLimit(`rl:api:v1:search:user:${user.id}`, { limit: apiRpm, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, message: "Too many requests. Please retry shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } }
    );
  }
  const meta = await getRequestMeta(req);
  if (meta.ip) {
    const ipRl = await rateLimit(`rl:api:v1:search:ip:${meta.ip}`, { limit: apiRpm * 2, windowMs: 60_000 });
    if (!ipRl.allowed) {
      return NextResponse.json(
        { ok: false, message: "Too many requests. Please retry shortly." },
        { status: 429, headers: { "Retry-After": String(ipRl.retryAfter) } }
      );
    }
  }

  const idempotencyKey = idempotencyKeyRaw || `auto:${hashToken(`${user.id}:${parsed.data.city}:${parsed.data.keyword}:${Date.now()}`)}`;
  const idempotencyRedisKey = buildIdempotencyKey(user.id, idempotencyKey);
  const idempotencyPayloadHash = buildIdempotencyPayloadHash({
    userId: user.id,
    city: parsed.data.city,
    keyword: parsed.data.keyword,
    deepSearch: parsed.data.deepSearch,
    pageToken: parsed.data.pageToken,
  });

  const existingIdempotencyRaw = await redis.get(idempotencyRedisKey);
  if (existingIdempotencyRaw) {
    try {
      const existing = JSON.parse(existingIdempotencyRaw) as IdempotencyCacheEntry;
      if (existing.payloadHash !== idempotencyPayloadHash) {
        return NextResponse.json(
          {
            ok: false,
            code: "IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD",
            message: "Idempotency-Key was already used with a different payload.",
          },
          { status: 409 }
        );
      }
      if (existing.state === "done") {
        const replayStatus = Number(existing.statusCode || 200);
        return NextResponse.json(existing.response, {
          status: replayStatus,
          headers: { "X-Idempotent-Replay": "true" },
        });
      }
      return NextResponse.json(
        { ok: false, code: "IDEMPOTENCY_IN_PROGRESS", message: "Aynı Idempotency-Key için işlem halen sürüyor." },
        { status: 409 }
      );
    } catch {
      // corrupt payload, continue by reclaiming key
    }
  }

  const claimed = await redis.set(
    idempotencyRedisKey,
    JSON.stringify({
      state: "processing",
      payloadHash: idempotencyPayloadHash,
      createdAtMs: Date.now(),
    } satisfies IdempotencyCacheEntry),
    "EX",
    86400,
    "NX"
  );
  if (claimed !== "OK") {
    return NextResponse.json(
      { ok: false, code: "IDEMPOTENCY_IN_PROGRESS", message: "Aynı Idempotency-Key için işlem halen sürüyor." },
      { status: 409 }
    );
  }

  try {
    // API usage metering:
    // - Cache hits (Redis/DB) do not trigger external Google spend, but can be abused at high volume.
    // - We charge a small credit fee on cache hits for Business API to align usage with billing.
    const normalizedCity = normalizeSearchInput(parsed.data.city);
    const normalizedKeyword = normalizeSearchInput(parsed.data.keyword);
    const cacheKey = buildGlobalSearchCacheKey({
      normalizedCity,
      normalizedKeyword,
      deepSearch: parsed.data.deepSearch,
      pageToken: parsed.data.pageToken,
    });

    let isCacheHit = false;
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        isCacheHit = true;
      } else {
        const dbCache = await withTenantTransaction(user.id, async (tx) =>
          tx.searchCache.findUnique({ where: { queryKey: cacheKey }, select: { expiresAt: true } }),
          { client: resolvePublicApiTenantClient() }
        );
        if (dbCache && dbCache.expiresAt > new Date()) isCacheHit = true;
      }
    } catch {
      // If cache backend is unavailable, treat as miss (fallback billing remains in searchPlacesInternal on miss).
      isCacheHit = false;
    }

    // --- NEW CENTRALIZED METERING ---
    const { shouldChargeCacheHit, buildCreditMetadata, METERING_CONFIG } = await import("@/lib/billing/search-metering");

    // Charge only when this request is actually a cache hit.
    // Cache misses are billed inside searchPlacesInternal based on real external work.
    const shouldCharge = isCacheHit && (await shouldChargeCacheHit(user.id, cacheKey));

    if (shouldCharge) {
      const cost = METERING_CONFIG.CACHE_HIT_COST;

      if ((user.credits ?? 0) < cost) {
        const insufficientRes = NextResponse.json(
          { ok: false, message: `Insufficient credits. This request requires ${cost} credits.` },
          { status: 402 }
        );
        await redis.set(
          idempotencyRedisKey,
          JSON.stringify({
            state: "done",
            payloadHash: idempotencyPayloadHash,
            statusCode: 402,
            response: { ok: false, message: `Insufficient credits. This request requires ${cost} credits.` },
            createdAtMs: Date.now(),
          } satisfies IdempotencyCacheEntry),
          "EX",
          86400
        );
        return insufficientRes;
      }

      await withTenantTransaction(user.id, async (tx: any) => {
        const updated = await tx.user.updateMany({
          where: { id: user.id, credits: { gte: cost } },
          data: { credits: { decrement: cost } },
        });
        if (updated.count === 0) throw new Error("Insufficient credits");

        await tx.creditTransaction.create({
          data: {
            userId: user.id,
            amount: -cost,
            type: "API_CACHE_HIT",
            description: "API v1 search (cache hit)",
            metadata: buildCreditMetadata({
              action: "CACHE_HIT",
              cacheKey,
              googleApiCalls: 0,
              estimatedGoogleSpend: 0,
              chargedCredits: cost,
              city: normalizedCity,
              keyword: normalizedKeyword,
              meteringChannel: "api_v1",
              idempotencyKeyHash: hashToken(idempotencyKey),
            })
          },
        });
      }, { client: resolvePublicApiTenantClient() });
    }

    const res = await searchPlacesInternal(
      parsed.data.city,
      parsed.data.keyword,
      undefined,
      parsed.data.pageToken,
      user.id,
      parsed.data.deepSearch,
      undefined,
      "default",
      {},
      { idempotencyKeyHash: hashToken(idempotencyKey) }
    );

    const successPayload = {
      ok: true,
      ...res,
      // The cache-hit fee for API calls is settled above, not inside searchPlacesInternal.
      ...(shouldCharge ? { chargedCredits: METERING_CONFIG.CACHE_HIT_COST } : {}),
    };
    await redis.set(
      idempotencyRedisKey,
      JSON.stringify({
        state: "done",
        payloadHash: idempotencyPayloadHash,
        statusCode: 200,
        response: successPayload,
        createdAtMs: Date.now(),
      } satisfies IdempotencyCacheEntry),
      "EX",
      86400
    );

    await publicApiPrisma.apiKey
      .update({
        where: { id: apiKeyRecord.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => { });

    await logAuditEvent({
      userId: user.id,
      action: "API_V1_SEARCH",
      ip: meta.ip,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
      route: meta.route || "/api/v1/search",
      apiKeyFingerprint: apiKeyRecord.fingerprint || apiKey.slice(-6),
      metadata: {
        city: parsed.data.city,
        keyword: parsed.data.keyword,
        deepSearch: parsed.data.deepSearch,
      },
    }).catch(() => { });

    return NextResponse.json(successPayload);
  } catch (e: any) {
    await Promise.resolve((redis as any).del?.(idempotencyRedisKey)).catch(() => { });
    const statusCode = Number(e?.statusCode || 500);
    const safeStatusCode = Number.isFinite(statusCode) && statusCode >= 400 ? statusCode : 500;
    const code = safeStatusCode === 503 ? "SERVICE_UNAVAILABLE" : "SEARCH_FAILED";
    const retryAfterSec =
      typeof e?.retryAfterSec === "number" && Number.isFinite(e.retryAfterSec)
        ? Math.max(1, Math.floor(e.retryAfterSec))
        : undefined;
    return NextResponse.json(
      { ok: false, code, message: e?.message || "Search failed" },
      {
        status: safeStatusCode,
        headers: retryAfterSec ? { "Retry-After": String(retryAfterSec) } : undefined,
      }
    );
  }
}
