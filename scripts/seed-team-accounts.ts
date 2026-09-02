import "dotenv/config";
import { PrismaClient, type UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

/**
 * Seeds the internal team accounts for LOCAL / STAGING environments.
 *
 *   TEAM_ACCOUNT_DEFAULT_PASSWORD='...' npx tsx scripts/seed-team-accounts.ts
 *
 * - The password comes only from the environment (no fallback) and is never printed.
 * - Existing accounts keep their password and 2FA settings; the seed only creates
 *   missing accounts. Set TEAM_ACCOUNT_RESET_PASSWORDS=1 to force-reset passwords.
 * - Refuses to run in production unless ALLOW_PROD_BOOTSTRAP=1 is set.
 */

const prisma = new PrismaClient();

type AccountSeed = {
    email: string;
    name: string;
    role: UserRole;
};

const TEAM_DEFAULT_PASSWORD = process.env.TEAM_ACCOUNT_DEFAULT_PASSWORD;
const RESET_PASSWORDS = process.env.TEAM_ACCOUNT_RESET_PASSWORDS === "1";

const accounts: AccountSeed[] = [
    { email: "furkan@zakrom.com", name: "Furkan", role: "USER" },
    { email: "furkanadmin@zakrom.com", name: "Furkan Admin", role: "USER" },
    { email: "semih@zakrom.com", name: "Semih", role: "USER" },
    { email: "semihadmin@zakrom.com", name: "Semih Admin", role: "USER" },
    { email: "mahmut@zakrom.com", name: "Mahmut", role: "USER" },
    { email: "mahmutadmin@zakrom.com", name: "Mahmut Admin", role: "USER" },
    { email: "tekay@zakrom.com", name: "Tekay", role: "USER" },
    { email: "tekayadmin@zakrom.com", name: "Tekay Admin", role: "USER" },
];

async function upsertAccount(account: AccountSeed, passwordHash: string) {
    const user = await prisma.user.upsert({
        where: { email: account.email },
        update: {
            name: account.name,
            role: account.role,
            emailVerified: new Date(),
            banned: false,
            bannedAt: null,
            bannedBy: null,
            bannedReason: null,
            ...(RESET_PASSWORDS ? { passwordHash, jwtValidFrom: new Date() } : {}),
        },
        create: {
            email: account.email,
            name: account.name,
            passwordHash,
            role: account.role,
            emailVerified: new Date(),
            subscriptionTier: "FREE",
            credits: 20,
            jwtValidFrom: new Date(),
        },
    });

    return user;
}

async function main() {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_BOOTSTRAP !== "1") {
        throw new Error("Refusing to run in production without ALLOW_PROD_BOOTSTRAP=1.");
    }
    if (!TEAM_DEFAULT_PASSWORD || TEAM_DEFAULT_PASSWORD.length < 12) {
        throw new Error("TEAM_ACCOUNT_DEFAULT_PASSWORD (min 12 chars) is required.");
    }

    console.log("Seeding team accounts...");
    const passwordHash = await bcrypt.hash(TEAM_DEFAULT_PASSWORD, 12);

    for (const account of accounts) {
        const user = await upsertAccount(account, passwordHash);
        console.log(`[OK] ${user.email} -> ${user.role}`);
    }
}

main()
    .catch((error) => {
        console.error("Failed to seed team accounts:", error instanceof Error ? error.message : error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
