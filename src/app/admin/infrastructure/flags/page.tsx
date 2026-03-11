import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { FeatureFlagsClient } from "./FeatureFlagsClient";

// Feature flags managed in Redis
const DEFAULT_FLAGS = [
    { key: "ff:SCRAPER_ENABLED", label: "Scraper Servisi", description: "Web scraping servisini aç/kapat", defaultValue: true },
    { key: "ff:WIDE_DISCOVERY_ENABLED", label: "Wide Discovery", description: "Batch ilçe taramalarını aç/kapat", defaultValue: true },
    { key: "ff:PUBLIC_API_ENABLED", label: "Public API (v1)", description: "Harici API erişimini aç/kapat", defaultValue: true },
    { key: "ff:SIGNUP_ENABLED", label: "Yeni Kayıtlar", description: "Yeni kullanıcı kayıtlarını aç/kapat", defaultValue: true },
    { key: "ff:STRIPE_PAYMENTS_ENABLED", label: "Stripe Ödemeler", description: "Ödeme almayı aç/kapat", defaultValue: true },
    { key: "ff:DEEP_SEARCH_ENABLED", label: "Deep Search", description: "Derin arama özelliğini aç/kapat", defaultValue: true },
    { key: "ff:EXPORT_ENABLED", label: "Export", description: "Dışa aktarma özelliğini aç/kapat", defaultValue: true },
];

export default async function FeatureFlagsPage() {
    try {
        await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    // Try to read current flag states from Redis
    let flagStates: Record<string, boolean> = {};
    try {
        const { default: Redis } = await import("ioredis");
        const redis = new Redis(process.env.REDIS_URL || "redis://localhost:6379");
        const pipeline = redis.pipeline();
        for (const flag of DEFAULT_FLAGS) {
            pipeline.get(flag.key);
        }
        const results = await pipeline.exec();
        if (results) {
            DEFAULT_FLAGS.forEach((flag, i) => {
                const [err, val] = results[i] || [];
                if (!err && val !== null) {
                    flagStates[flag.key] = val === "true";
                } else {
                    flagStates[flag.key] = flag.defaultValue;
                }
            });
        }
        await redis.quit();
    } catch {
        // Redis unavailable — use defaults
        for (const flag of DEFAULT_FLAGS) {
            flagStates[flag.key] = flag.defaultValue;
        }
    }

    const flags = DEFAULT_FLAGS.map((f) => ({
        ...f,
        enabled: flagStates[f.key] ?? f.defaultValue,
    }));

    return <FeatureFlagsClient flags={flags} />;
}
