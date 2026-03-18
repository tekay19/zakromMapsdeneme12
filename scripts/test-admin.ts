import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";
import { UserRole } from "@prisma/client";

async function runAllTests() {
    console.log("=========================================");
    console.log(" ZAKROM - SUPER ADMIN PANEL TEST SCRIPT");
    console.log("=========================================\n");

    let passed = 0;
    let failed = 0;

    const runTest = async (name: string, fn: () => Promise<void>) => {
        try {
            await fn();
            console.log(`✅ [PASS] ${name}`);
            passed++;
        } catch (error: any) {
            console.error(`❌ [FAIL] ${name} -> ${error.message || error}`);
            failed++;
        }
    };

    // Phase 1: Foundation
    console.log("--- PHASE 1: FOUNDATION ---");
    await runTest("Database Connection (PostgreSQL)", async () => {
        const dbRes = await prisma.$queryRaw`SELECT 1 as result`;
        if (!Array.isArray(dbRes) || dbRes.length !== 1) throw new Error("Invalid DB response");
    });

    await runTest("User Roles Configuration", async () => {
        const roles = Object.values(UserRole);
        if (!roles.includes("SUPER_ADMIN")) throw new Error("Missing SUPER_ADMIN role");
        if (!roles.includes("USER")) throw new Error("Missing USER role");
        if (roles.includes("ADMIN")) throw new Error("Legacy ADMIN role should not exist");
        if (roles.includes("SUPPORT")) throw new Error("Legacy SUPPORT role should not exist");
    });

    // Phase 2: CRM & Users
    console.log("\n--- PHASE 2: CRM & USERS ---");
    await runTest("Users Table Accessibility", async () => {
        const count = await prisma.user.count();
        if (typeof count !== "number") throw new Error("Cannot count users");
    });

    await runTest("Audit Logs System", async () => {
        const count = await prisma.auditLog.count();
        if (typeof count !== "number") throw new Error("Cannot count audit logs");
    });

    // Phase 3: Finance & Analytics
    console.log("\n--- PHASE 3: FINANCE & ANALYTICS ---");
    await runTest("Credit Transactions", async () => {
        const count = await prisma.creditTransaction.count();
        if (typeof count !== "number") throw new Error("Cannot access credit transactions");
    });

    await runTest("Stripe Webhook Events", async () => {
        const count = await prisma.stripeWebhookEvent.count();
        if (typeof count !== "number") throw new Error("Cannot access stripe webhooks");
    });

    await runTest("MRR Calculation Check", async () => {
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);

        await prisma.creditTransaction.aggregate({
            where: {
                type: "TOPUP",
                createdAt: { gte: startOfMonth },
            },
            _sum: { amount: true },
        });
    });

    // Phase 4: Infrastructure & Operations
    console.log("\n--- PHASE 4: INFRASTRUCTURE & OPS ---");
    let redisIsUp = false;
    await runTest("Redis Connection (Health Check)", async () => {
        try {
            const ping = await redis.ping();
            if (ping === "PONG") {
                redisIsUp = true;
            } else {
                throw new Error("Redis did not respond with PONG");
            }
        } catch (e: any) {
            throw new Error(`Redis kapalı veya ulaşılamıyor: ${e.message}`);
        }
    });

    if (redisIsUp) {
        await runTest("Cache Explorer / Feature Flags", async () => {
            await redis.set("feature_flag:test_flag_script", "1");
            const flagVal = await redis.get("feature_flag:test_flag_script");
            if (flagVal !== "1") throw new Error("Failed to write/read from Redis");
            await redis.del("feature_flag:test_flag_script");
        });
    } else {
        console.log("⚠️  [SKIP] Cache Explorer / Feature Flags (Redis is down)");
    }

    console.log("\n=========================================");
    console.log(` RESULTS: ${passed} Passed, ${failed} Failed`);
    console.log("=========================================");

    await prisma.$disconnect();
    redis.disconnect();

    // Give process a bit of time to flush logs before exiting
    setTimeout(() => {
        if (failed > 0) {
            process.exit(1);
        } else {
            // We exit 0 even if Redis was skipped, because we handled it gracefully.
            // If you want it to fail boldly when Redis is down, change this logic.
            process.exit(0);
        }
    }, 500);
}

runAllTests();
