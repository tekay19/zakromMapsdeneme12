import { prisma } from "@/lib/prisma";
import {
    buildApiKeyFingerprint,
    buildApiKeyToken,
    hashApiKey,
    normalizeApiKeyScopes,
    resolveDefaultApiKeyExpiry,
    resolveDefaultApiKeyRateLimit,
} from "@/lib/auth/api-key";

/**
 * Issues a public API key for an existing BUSINESS user through the ApiKey model
 * (scoped, rate limited, expiring, revocable) — never through the legacy
 * `User.apiKeyHash` field.
 *
 *   API_KEY_USER_EMAIL=customer@example.com npx tsx scripts/create-api-user.ts
 *
 * The raw key is printed exactly once; only its hash is stored.
 */
async function createApiKey() {
    const email = process.env.API_KEY_USER_EMAIL?.trim().toLowerCase();
    if (!email) {
        throw new Error("API_KEY_USER_EMAIL is required.");
    }

    const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, subscriptionTier: true, banned: true },
    });
    if (!user) {
        throw new Error(`User not found: ${email}`);
    }
    if (user.banned) {
        throw new Error(`User is banned: ${email}`);
    }
    if (user.subscriptionTier !== "BUSINESS") {
        throw new Error(`Public API requires the BUSINESS tier (current: ${user.subscriptionTier}).`);
    }

    const token = buildApiKeyToken();
    const apiKey = await prisma.apiKey.create({
        data: {
            userId: user.id,
            keyHash: hashApiKey(token),
            fingerprint: buildApiKeyFingerprint(token),
            scopes: normalizeApiKeyScopes(process.env.API_KEY_SCOPES?.split(",")),
            rateLimitPerMin: resolveDefaultApiKeyRateLimit(),
            expiresAt: resolveDefaultApiKeyExpiry(),
        },
        select: { id: true, fingerprint: true, scopes: true, rateLimitPerMin: true, expiresAt: true },
    });

    console.log(`API key issued for ${user.email}`);
    console.log(`Key id: ${apiKey.id} (fingerprint …${apiKey.fingerprint})`);
    console.log(`Scopes: ${apiKey.scopes.join(", ")} | ${apiKey.rateLimitPerMin} req/min | expires ${apiKey.expiresAt.toISOString()}`);
    console.log("");
    console.log("Store this key now — it will not be shown again:");
    console.log(token);
}

createApiKey()
    .catch((e) => {
        console.error("Error:", e instanceof Error ? e.message : e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
