import { getCacheHitCreditCost } from "@/lib/constants/pricing";
import { redis } from "@/lib/redis";
import { createHash } from "crypto";

export const METERING_CONFIG = {
    CACHE_HIT_COST: getCacheHitCreditCost(),
    GRACE_SECONDS: 15, // 15 seconds grace period for duplicate/follow-up hits
} as const;

function hashToken(token: string) {
    return createHash("sha256").update(token).digest("hex");
}

/**
 * Checks if a cache hit should be charged, handling the grace window.
 * Returns true if the user should be charged.
 */
export async function shouldChargeCacheHit(userId: string, cacheKey: string): Promise<boolean> {
    if (METERING_CONFIG.CACHE_HIT_COST <= 0) return false;

    const keyHash = hashToken(cacheKey);
    // Key to track if we recently charged for this specific search result
    const graceKey = `metering:charged:${userId}:${keyHash}`;

    try {
        // Try to set the key with NX (only if not exists) and EX (expire)
        const result = await redis.set(graceKey, "1", "EX", METERING_CONFIG.GRACE_SECONDS, "NX");

        // If result is "OK", it means the key didn't exist -> First hit -> Charge
        // If result is null, it means key exists -> Within grace period -> Don't charge
        return result === "OK";
    } catch (error) {
        // Fail-closed: If Redis fails, we default to charging to prevent free abuse loops
        // consistent with the "fail-closed" philosophy of this plan.
        console.warn("[Metering] Redis error during grace check, defaulting to charge:", error);
        return true;
    }
}

/**
 * Reopens the grace window after a charge attempt that did not go through
 * (e.g. insufficient balance), so the next hit is billed instead of riding free.
 */
export async function clearCacheHitCharge(userId: string, cacheKey: string): Promise<void> {
    const graceKey = `metering:charged:${userId}:${hashToken(cacheKey)}`;
    try {
        await redis.del(graceKey);
    } catch {
        // Best effort; the key expires on its own after GRACE_SECONDS.
    }
}

/**
 * Standardized metadata for credit transactions to ensure visibility
 */
export function buildCreditMetadata(args: {
    action: "SEARCH_INIT" | "SEARCH_PAGE" | "CACHE_HIT" | "UNLOCK_CONTACT";
    city?: string;
    keyword?: string;
    googleApiCalls?: number;
    estimatedGoogleSpend?: number;
    guardrailState?: string;
    [key: string]: any;
}) {
    return {
        ...args,
        timestamp: new Date().toISOString(),
        schemaVersion: "v2_profitability",
    };
}
