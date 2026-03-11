import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
    const email = 'no2fa@zakrom.pro';
    const password = 'Password123!';
    const hashedPassword = await bcrypt.hash(password, 10);

    const admin = await prisma.user.upsert({
        where: { email },
        update: {
            role: 'SUPER_ADMIN',
            passwordHash: hashedPassword,
            twoFactorEnabled: false,
            twoFactorEmailEnabled: false,
            twoFactorTotpEnabled: false,
        },
        create: {
            email,
            name: 'No 2FA Admin',
            passwordHash: hashedPassword,
            role: 'SUPER_ADMIN',
            emailVerified: new Date(),
            twoFactorEnabled: false,
            twoFactorEmailEnabled: false,
            twoFactorTotpEnabled: false,
        },
    });

    console.log('2FA-Disabled Admin account created/updated:');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log(`Role: ${admin.role}`);
    console.log(`2FA Enabled: ${admin.twoFactorEnabled}`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
