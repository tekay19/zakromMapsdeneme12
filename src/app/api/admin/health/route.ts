import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

function resolveScraperHealthUrls() {
    const configured = (process.env.PYTHON_SERVICE_URL || process.env.SCRAPER_SERVICE_URL || "http://127.0.0.1:8000").trim();
    const candidates = [configured];

    try {
        const parsed = new URL(configured);
        if (parsed.hostname === "localhost") {
            parsed.hostname = "127.0.0.1";
            candidates.push(parsed.toString());
        }
    } catch {
        // ignore invalid URL here and let fetch surface the failure
    }

    return Array.from(new Set(candidates.map((value) => (value.endsWith("/") ? value : `${value}/`))));
}

export async function GET() {
    try {
        await requireAdmin();

        const health = {
            database: { status: "unknown", latencyMs: 0 },
            redis: { status: "unknown", latencyMs: 0 },
            scraper: { status: "unknown", latencyMs: 0 },
        };

        // 1. Database Check
        try {
            const start = Date.now();
            await prisma.$queryRaw`SELECT 1`;
            health.database = { status: "healthy", latencyMs: Date.now() - start };
        } catch (e: any) {
            health.database = { status: "error", latencyMs: 0 };
        }

        // 2. Redis Check
        try {
            const start = Date.now();
            await redis.ping();
            health.redis = { status: "healthy", latencyMs: Date.now() - start };
        } catch (e: any) {
            health.redis = { status: "error", latencyMs: 0 };
        }

        // 3. Scraper Service Check
        try {
            const start = Date.now();
            let scraperHealthy = false;

            for (const scraperUrl of resolveScraperHealthUrls()) {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 3000);
                try {
                    const res = await fetch(scraperUrl, {
                        signal: controller.signal
                    });
                    if (res.ok) {
                        scraperHealthy = true;
                        health.scraper = { status: "healthy", latencyMs: Date.now() - start };
                        break;
                    }
                } finally {
                    clearTimeout(timeout);
                }
            }

            if (!scraperHealthy) {
                health.scraper = { status: "error", latencyMs: 0 };
            }
        } catch (e: any) {
            health.scraper = { status: "error", latencyMs: 0 };
        }

        return Response.json(health);
    } catch (error) {
        return adminErrorResponse(error);
    }
}
