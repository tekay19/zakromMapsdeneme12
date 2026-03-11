import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { redis } from "@/lib/redis";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
    try {
        await requireAdmin();

        const { searchParams } = new URL(request.url);
        const pattern = searchParams.get("pattern") || "*";
        const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10)));

        // Warning: `keys` command blocks Redis, use scan for production
        // But for an admin panel with limited keys, it's acceptable for now.
        // We will mock pagination since `keys` returns all at once locally.
        const allKeys = await redis.keys(pattern);

        const total = allKeys.length;
        const startIndex = (page - 1) * limit;
        const keysOnPage = allKeys.slice(startIndex, startIndex + limit);

        const keysWithDetails = await Promise.all(
            keysOnPage.map(async (k: string) => {
                const type = await redis.type(k);
                const ttl = await redis.ttl(k);
                // Try to get a tiny preview and size if it's a string
                let size = 0;
                let preview = "";

                if (type === "string") {
                    const val = await redis.get(k);
                    if (val) {
                        size = new Blob([val]).size;
                        preview = val.slice(0, 100) + (val.length > 100 ? "..." : "");
                    }
                } else if (type === "hash") {
                    size = await redis.hlen(k);
                }

                return {
                    key: k,
                    type,
                    ttlSeconds: ttl,
                    sizeBytes: size,
                    preview
                };
            })
        );

        return Response.json({
            keys: keysWithDetails,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}

export async function DELETE(request: Request) {
    try {
        const admin = await requireAdmin("SUPER_ADMIN");
        const { searchParams } = new URL(request.url);
        const key = searchParams.get("key");

        if (!key) {
            return Response.json({ error: "Key belirtilmedi" }, { status: 400 });
        }

        const deleted = await redis.del(key);

        if (deleted) {
            await prisma.auditLog.create({
                data: {
                    userId: admin.userId,
                    action: "ADMIN_CACHE_FLUSH",
                    ip: request.headers.get("x-forwarded-for") || "",
                    metadata: { key }
                }
            });
        }

        return Response.json({ success: true, deletedCount: deleted });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
