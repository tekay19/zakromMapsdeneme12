import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { redis } from "@/lib/redis";

export async function GET() {
    try {
        await requireAdmin();

        const keys = await redis.keys("feature_flag:*");

        const flags = await Promise.all(
            keys.map(async (key: string) => {
                const name = key.replace("feature_flag:", "");
                const val = await redis.get(key);
                return { name, enabled: val === "1" || val === "true" };
            })
        );

        // Pre-fill default ones if they don't exist yet
        const defaults = [
            "stripe_payments",
            "python_scraper_v2",
            "beta_mode",
            "signups_enabled",
            "deep_search"
        ];

        const mergedFlags = [...flags];
        for (const defaultFlag of defaults) {
            if (!flags.some((f: { name: string }) => f.name === defaultFlag)) {
                mergedFlags.push({ name: defaultFlag, enabled: false });
            }
        }

        return Response.json({ flags: mergedFlags });
    } catch (error) {
        return adminErrorResponse(error);
    }
}

export async function POST(request: Request) {
    try {
        await requireAdmin();
        const body = await request.json();
        const { name, enabled } = body;

        if (!name) {
            return Response.json({ error: "Feature flag ismi zorunludur." }, { status: 400 });
        }

        await redis.set(`feature_flag:${name}`, enabled ? "1" : "0");

        return Response.json({ success: true, name, enabled });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
