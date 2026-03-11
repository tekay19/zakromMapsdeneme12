import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
    const email = 'business@zakrom.pro';
    const password = 'business_password_123';
    const hashedPassword = await bcrypt.hash(password, 10);

    console.log('Creating user: ' + email);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
        console.log('User exists, updating...');
        await prisma.user.update({
            where: { email },
            data: {
                subscriptionTier: 'BUSINESS',
                credits: 7500,
                twoFactorEnabled: false,
                twoFactorEmailEnabled: false,
                twoFactorTotpEnabled: false,
                passwordHash: hashedPassword,
                emailVerified: new Date(),
            }
        });
    } else {
        console.log('User creating...');
        await prisma.user.create({
            data: {
                email,
                passwordHash: hashedPassword,
                name: 'Business User',
                subscriptionTier: 'BUSINESS',
                credits: 7500,
                twoFactorEnabled: false,
                twoFactorEmailEnabled: false,
                twoFactorTotpEnabled: false,
                emailVerified: new Date(),
            },
        });
    }

    console.log('User created/updated successfully.');
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
