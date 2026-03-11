import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";

export async function POST(request: Request) {
    try {
        const admin = await requireAdmin();

        const body = await request.json();
        const { cacheId, queryKey } = body;

        if (!cacheId || !queryKey) {
            return Response.json({ error: "cacheId ve queryKey gereklidir." }, { status: 400 });
        }

        // Delete from PostgreSQL SearchCache
        const deleted = await prisma.searchCache.delete({
            where: { id: cacheId },
        }).catch(() => null);

        if (!deleted) {
            return Response.json({ error: "Cache kaydi bulunamadi." }, { status: 404 });
        }

        // Try to also delete from Redis if available
        try {
            const { default: Redis } = await import("ioredis");
            const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379");
            // Delete related redis keys
            const relatedKeys = await redis.keys(`*${queryKey.substring(0, 20)}*`);
            if (relatedKeys.length > 0 && relatedKeys.length < 100) {
                await redis.del(...relatedKeys);
            }
            await redis.quit();
        } catch {
            // Redis unavailable — still success since PostgreSQL entry was deleted
        }

        void logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_CACHE_EVICT",
            metadata: {
                cacheId,
                queryKey,
                adminEmail: admin.email,
            },
        });

        return Response.json({ success: true });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
