// Seed script to create BUSINESS tier admin user
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
    const email = 'admin@zakrom.com';
    const password = 'Admin123!';

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create or update a loginable super-admin user.
    // Email OTP works on first login because email 2FA is enabled by default.
    const user = await prisma.user.upsert({
        where: { email },
        update: {
            subscriptionTier: 'BUSINESS',
            credits: 999999,
            role: 'SUPER_ADMIN',
            twoFactorEnabled: true,
            twoFactorEmailEnabled: true,
            twoFactorTotpEnabled: false,
            emailVerified: new Date(),
        },
        create: {
            email,
            name: 'Admin',
            passwordHash,
            subscriptionTier: 'BUSINESS',
            credits: 999999,
            role: 'SUPER_ADMIN',
            twoFactorEnabled: true,
            twoFactorEmailEnabled: true,
            twoFactorTotpEnabled: false,
            emailVerified: new Date(),
        },
    });

    console.log('✅ Admin user created/updated:');
    console.log('   Email:', email);
    console.log('   Password:', password);
    console.log('   Tier:', user.subscriptionTier);
    console.log('   Credits:', user.credits);
    console.log('   Role:', user.role);
    console.log('   2FA:', user.twoFactorEnabled ? 'Enabled' : 'Disabled');
    console.log('   First Login:', 'Password + email OTP required');
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
