import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { extractAdminStepUpPayload, requireAdminStepUp } from "@/lib/admin/step-up";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";

function isSafeCacheQuery(value: string) {
  return /^[a-zA-Z0-9:_-]*$/.test(value);
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin("manage_cache");
    const body = await request.json();

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "cache_evict",
      payload: extractAdminStepUpPayload(body),
      request,
    });
    const cacheId = typeof body.cacheId === "string" ? body.cacheId.trim() : "";
    const queryKey = typeof body.queryKey === "string" ? body.queryKey.trim() : "";
    const redisKey = typeof body.redisKey === "string" ? body.redisKey.trim() : "";
    const namespace = typeof body.namespace === "string" ? body.namespace.trim() : "";

    if (!cacheId || !queryKey) {
      return Response.json({ error: "cacheId ve queryKey gereklidir." }, { status: 400 });
    }

    if (redisKey && !isSafeCacheQuery(redisKey)) {
      return Response.json({ error: "redisKey exact match olmali." }, { status: 400 });
    }

    if (namespace && !isSafeCacheQuery(namespace)) {
      return Response.json({ error: "namespace guvenli bir prefix olmali." }, { status: 400 });
    }

    const deleted = await prisma.searchCache.delete({
      where: { id: cacheId },
    }).catch(() => null);

    if (!deleted) {
      return Response.json({ error: "Cache kaydi bulunamadi." }, { status: 404 });
    }

    if (redisKey) {
      await redis.del(redisKey);
    } else if (namespace) {
      let cursor = "0";
      const keysToDelete: string[] = [];
      do {
        const [nextCursor, keys] = await redis.scan(cursor, "MATCH", `${namespace}*`, "COUNT", "100");
        cursor = nextCursor;
        keysToDelete.push(...keys);
      } while (cursor !== "0" && keysToDelete.length < 1000);

      if (keysToDelete.length > 0) {
        await redis.del(...keysToDelete);
      }
    }

    const requestMeta = await getRequestMeta(request);
    await logAuditEvent({
      actorUserId: admin.userId,
      actorRole: admin.role,
      action: "ADMIN_CACHE_EVICT",
      targetType: "search_cache",
      targetId: cacheId,
      ip: requestMeta.ip,
      userAgent: requestMeta.userAgent,
      requestId: requestMeta.requestId,
      route: requestMeta.route,
      metadata: {
        cacheId,
        queryKey,
        redisKey: redisKey || null,
        namespace: namespace || null,
      },
      result: "success",
    });

    return Response.json({ success: true });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
