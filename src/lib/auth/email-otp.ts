import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth/tokens";
import { sendTwoFactorEmail } from "@/lib/auth/email";
import { randomInt } from "crypto";
import type { TwoFactorTokenPurpose } from "@prisma/client";
import { rateLimit } from "@/lib/auth/rate-limit";

export async function issueEmailOtp(
    userId: string,
    email: string,
    ttlMinutes = 10,
    purpose: TwoFactorTokenPurpose = "LOGIN"
) {
    // Rate limit OTP issuance: max 3 per user per 5 minutes
    const { allowed } = await rateLimit(`otp:issue:${userId}`, { limit: 3, windowMs: 300_000 });
    if (!allowed) {
        throw new Error("Cok fazla OTP istegi. Lutfen biraz sonra tekrar deneyin.");
    }

    await prisma.twoFactorToken.deleteMany({ where: { userId, purpose } });
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const tokenHash = hashToken(code);
    await prisma.twoFactorToken.create({
        data: {
            userId,
            purpose,
            tokenHash,
            expires: new Date(Date.now() + ttlMinutes * 60 * 1000),
        },
    });
    await sendTwoFactorEmail(email, code);
}

export async function verifyEmailOtp(
    userId: string,
    code: string,
    purpose: TwoFactorTokenPurpose = "LOGIN"
) {
    // Rate limit OTP verification: max 5 attempts per user per 5 minutes
    const { allowed } = await rateLimit(`otp:verify:${userId}`, { limit: 5, windowMs: 300_000 });
    if (!allowed) {
        throw new Error("Cok fazla basarisiz deneme. Lutfen 5 dakika sonra tekrar deneyin.");
    }

    const tokenHash = hashToken(code);
    const token = await prisma.twoFactorToken.findFirst({
        where: {
            userId,
            purpose,
            tokenHash,
            usedAt: null,
            expires: { gt: new Date() },
        },
    });
    if (!token) return false;
    await prisma.twoFactorToken.update({
        where: { id: token.id },
        data: { usedAt: new Date() },
    });
    return true;
}
