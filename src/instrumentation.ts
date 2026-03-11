export async function register() {
    process.env.DATABASE_RUNTIME_ROLE = process.env.DATABASE_RUNTIME_ROLE || "web";
    if (!process.env.DATABASE_URL && process.env.DATABASE_URL_WEB) {
        process.env.DATABASE_URL = process.env.DATABASE_URL_WEB;
    }

    const isEdgeRuntime = process.env.NEXT_RUNTIME === "edge";
    if (isEdgeRuntime) {
        return;
    }

    if (process.env.NODE_ENV === "production") {
        const { validateDatabaseRoleConfig } = await import("@/lib/db/role-separated-prisma");
        validateDatabaseRoleConfig("web");
        if (process.env.PUBLIC_API_DB_ROLE_STRICT === "true") {
            validateDatabaseRoleConfig("public_api");
        }

        const { validateScrapeProviderConfig } = await import("@/lib/scraper/provider-factory");
        validateScrapeProviderConfig({ strict: true });
    }
    // Worker bootstrap is intentionally disabled in web runtime.
    // Background processors run in a dedicated worker process.
}
