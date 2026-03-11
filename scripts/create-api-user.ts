import { prisma } from "@/lib/prisma";
import { createHash } from "crypto";

async function createApiUser() {
    const apiKey = "sk_test_1234567890";
    const apiKeyHash = createHash("sha256").update(apiKey).digest("hex");
    const email = "curl_test@zakrom.com";

    console.log(`🔐 Creating API user ${email} with key ${apiKey}...`);

    const user = await prisma.user.upsert({
        where: { email },
        update: {
            apiKeyHash,
            subscriptionTier: "BUSINESS", // Needs access
            credits: 500
        },
        create: {
            email,
            name: "Curl Test User",
            apiKeyHash,
            subscriptionTier: "BUSINESS",
            credits: 500
        }
    });

    console.log("✅ User ready. Use this curl command:");
    console.log(`curl -X POST http://89.167.7.159/api/v1/search \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"city": "Berlin", "keyword": "pizza", "deepSearch": false}'`);
}

createApiUser()
    .catch((e) => {
        console.error("❌ Error:", e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
