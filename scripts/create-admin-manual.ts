import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
    const email = 'admin@zakrom.pro';
    const password = 'Password123!';
    const hashedPassword = await bcrypt.hash(password, 10);

    const admin = await prisma.user.upsert({
        where: { email },
        update: {
            role: 'SUPER_ADMIN',
            passwordHash: hashedPassword,
        },
        create: {
            email,
            name: 'Super Admin',
            passwordHash: hashedPassword,
            role: 'SUPER_ADMIN',
            emailVerified: new Date(),
        },
    });

    console.log('Admin account created/updated:');
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log(`Role: ${admin.role}`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
