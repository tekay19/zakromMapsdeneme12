import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth/password";

/**
 * Bootstraps a single BUSINESS-tier user from environment variables.
 *
 *   ADMIN_BOOTSTRAP_EMAIL=you@example.com ADMIN_BOOTSTRAP_PASSWORD='...' npx tsx scripts/create-admin-user.ts
 *
 * No credential is hardcoded and nothing secret is printed. The script refuses
 * to run against a production database unless ALLOW_PROD_BOOTSTRAP=1 is set.
 */
async function createAdminUser() {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_BOOTSTRAP !== "1") {
        throw new Error("Refusing to run in production without ALLOW_PROD_BOOTSTRAP=1.");
    }

    const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
    const name = process.env.ADMIN_BOOTSTRAP_NAME?.trim() || null;

    if (!email || !password) {
        throw new Error("ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD are required.");
    }
    if (password.length < 12) {
        throw new Error("ADMIN_BOOTSTRAP_PASSWORD must be at least 12 characters.");
    }

    const hashedPassword = await hashPassword(password);

    const user = await prisma.user.upsert({
        where: { email },
        update: {
            passwordHash: hashedPassword,
            emailVerified: new Date(),
            subscriptionTier: "BUSINESS",
            role: "USER",
            ...(name ? { name } : {}),
        },
        create: {
            email,
            name,
            passwordHash: hashedPassword,
            emailVerified: new Date(),
            subscriptionTier: "BUSINESS",
            credits: 50000,
            role: "USER",
        },
    });

    console.log("User created/updated.");
    console.log(`ID: ${user.id}`);
    console.log(`Email: ${user.email}`);
    console.log(`Tier: ${user.subscriptionTier}`);
}

createAdminUser()
    .catch((e) => {
        console.error("Error creating user:", e instanceof Error ? e.message : e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
