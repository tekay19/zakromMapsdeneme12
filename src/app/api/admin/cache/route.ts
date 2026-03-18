import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { redis } from "@/lib/redis";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";

function isSafeCacheQuery(value: string) {
  return /^[a-zA-Z0-9:_-]*$/.test(value);
}

async function readRedisKeyDetails(key: string) {
  const type = await redis.type(key);
  const ttl = await redis.ttl(key);
  let size = 0;
  let preview = "";

  if (type === "string") {
    const value = await redis.get(key);
    if (value) {
      size = Buffer.byteLength(value, "utf8");
      preview = value.slice(0, 120) + (value.length > 120 ? "..." : "");
    }
  } else if (type === "hash") {
    size = await redis.hlen(key);
  }

  return {
    key,
    type,
    ttlSeconds: ttl,
    sizeBytes: size,
    preview,
  };
}

export async function GET(request: Request) {
  try {
    await requireAdmin("manage_cache");

    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode") === "exact" ? "exact" : "namespace";
    const query = (searchParams.get("query") || "").trim();
    const cursor = searchParams.get("cursor") || "0";
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10)));

    if (query && !isSafeCacheQuery(query)) {
      return Response.json({ error: "Yalnizca exact key veya guvenli namespace sorgusu kullanilabilir." }, { status: 400 });
    }

    if (mode === "exact" && query) {
      const exists = await redis.exists(query);
      if (!exists) {
        return Response.json({ keys: [], nextCursor: null, mode, query });
      }

      return Response.json({
        keys: [await readRedisKeyDetails(query)],
        nextCursor: null,
        mode,
        query,
      });
    }

    const pattern = query ? `${query}*` : "*";
    let nextCursor = cursor;
    const collected: string[] = [];

    do {
      const [resolvedCursor, keys] = await redis.scan(nextCursor, "MATCH", pattern, "COUNT", String(limit));
      nextCursor = resolvedCursor;
      for (const key of keys) {
        collected.push(key);
        if (collected.length >= limit) {
          break;
        }
      }
    } while (nextCursor !== "0" && collected.length < limit);

    const keysWithDetails = await Promise.all(collected.map((key) => readRedisKeyDetails(key)));

    return Response.json({
      keys: keysWithDetails,
      nextCursor: nextCursor === "0" ? null : nextCursor,
      mode,
      query,
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const admin = await requireAdmin("manage_cache");
    const { searchParams } = new URL(request.url);
    const key = (searchParams.get("key") || "").trim();

    if (!key || !isSafeCacheQuery(key)) {
      return Response.json({ error: "Silme icin exact key gereklidir." }, { status: 400 });
    }

    const deleted = await redis.del(key);

    if (deleted) {
      const requestMeta = await getRequestMeta(request);
      await logAuditEvent({
        actorUserId: admin.userId,
        actorRole: admin.role,
        action: "ADMIN_CACHE_FLUSH",
        targetType: "cache_key",
        targetId: key,
        ip: requestMeta.ip,
        userAgent: requestMeta.userAgent,
        requestId: requestMeta.requestId,
        route: requestMeta.route,
        metadata: { key, mode: "exact" },
        result: "success",
      });
    }

    return Response.json({ success: true, deletedCount: deleted });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
