import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { logAuditEvent } from "@/lib/auth/audit";

const VALID_FLAGS = [
    "ff:SCRAPER_ENABLED",
    "ff:WIDE_DISCOVERY_ENABLED",
    "ff:PUBLIC_API_ENABLED",
    "ff:SIGNUP_ENABLED",
    "ff:STRIPE_PAYMENTS_ENABLED",
    "ff:DEEP_SEARCH_ENABLED",
    "ff:EXPORT_ENABLED",
];

export async function POST(request: Request) {
    try {
        const admin = await requireAdmin();

        const body = await request.json();
        const { key, enabled } = body;

        if (!key || typeof enabled !== "boolean") {
            return Response.json({ error: "key (string) ve enabled (boolean) gereklidir." }, { status: 400 });
        }

        if (!VALID_FLAGS.includes(key)) {
            return Response.json({ error: "Gecersiz feature flag." }, { status: 400 });
        }

        // Set in Redis
        const { default: Redis } = await import("ioredis");
        const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379");
        await redis.set(key, String(enabled));
        await redis.quit();

        void logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_FEATURE_FLAG",
            metadata: {
                flag: key,
                enabled,
                adminEmail: admin.email,
            },
        });

        return Response.json({ success: true, key, enabled });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
