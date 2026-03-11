import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
    const email = 'pro@example.com';
    const password = 'Password123!';
    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.upsert({
        where: { email },
        update: {
            subscriptionTier: 'PRO',
            credits: 10000,
            passwordHash: hashedPassword,
            emailVerified: new Date(),
            twoFactorEnabled: false,
            twoFactorEmailEnabled: false,
            twoFactorTotpEnabled: false
        },
        create: {
            email,
            name: 'Pro User',
            passwordHash: hashedPassword,
            subscriptionTier: 'PRO',
            credits: 10000,
            emailVerified: new Date(),
            twoFactorEnabled: false,
            twoFactorEmailEnabled: false,
            twoFactorTotpEnabled: false
        }
    });

    console.log(`[ SUCCESS ] Pro user created/updated!`);
    console.log(`Email: ${user.email}`);
    console.log(`Password: ${password}`);
    console.log(`Credits: ${user.credits}`);
    console.log(`Tier: ${user.subscriptionTier}`);
}

main()
    .catch(e => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
