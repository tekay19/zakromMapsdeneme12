import "dotenv/config";
import { PrismaClient, type UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

type AccountSeed = {
    email: string;
    name: string;
    role: UserRole;
};

const TEAM_DEFAULT_PASSWORD = process.env.TEAM_ACCOUNT_DEFAULT_PASSWORD || "ChangeMe123!";

// Legacy ADMIN accounts are now seeded as USER because the app only keeps USER and SUPER_ADMIN roles.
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

async function upsertAccount(account: AccountSeed) {
    const passwordHash = await bcrypt.hash(TEAM_DEFAULT_PASSWORD, 10);

    const user = await prisma.user.upsert({
        where: { email: account.email },
        update: {
            name: account.name,
            passwordHash,
            role: account.role,
            emailVerified: new Date(),
            twoFactorEnabled: false,
            twoFactorEmailEnabled: false,
            twoFactorTotpEnabled: false,
            banned: false,
            bannedAt: null,
            bannedBy: null,
            bannedReason: null,
            jwtValidFrom: new Date(),
        },
        create: {
            email: account.email,
            name: account.name,
            passwordHash,
            role: account.role,
            emailVerified: new Date(),
            subscriptionTier: "FREE",
            credits: 20,
            twoFactorEnabled: false,
            twoFactorEmailEnabled: false,
            twoFactorTotpEnabled: false,
            jwtValidFrom: new Date(),
        },
    });

    return user;
}

async function main() {
    console.log("Seeding team accounts...");

    for (const account of accounts) {
        const user = await upsertAccount(account);
        console.log(`[OK] ${user.email} -> ${user.role} | 2FA=false`);
    }

    console.log("");
    console.log("Default credential:");
    for (const account of accounts) {
        console.log(`${account.email} | ${TEAM_DEFAULT_PASSWORD}`);
    }
}

main()
    .catch((error) => {
        console.error("Failed to seed team accounts:", error);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
