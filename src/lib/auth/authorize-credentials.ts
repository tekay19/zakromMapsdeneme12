import { prisma } from "@/lib/prisma";
import { normalizeEmail } from "@/lib/auth/validation";
import { verifyPassword } from "@/lib/auth/password";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyTotp } from "@/lib/auth/totp";
import { verifyEmailOtp } from "@/lib/auth/email-otp";
import { verifyRecoveryCode } from "@/lib/auth/recovery-code";
import { rateLimit } from "@/lib/auth/rate-limit";
import {
    consumeLoginChallenge,
    recordLoginChallengeFailure,
    verifyLoginChallenge,
} from "@/lib/auth/login-challenge";
import { canAccessSuperAdminPanel } from "@/lib/admin/access";

const LOGIN_OTP_METHODS = ["email", "totp", "recovery_code"] as const;

type LoginOtpMethod = (typeof LOGIN_OTP_METHODS)[number];

export type CredentialsInput = Partial<Record<"email" | "password" | "otp" | "otpMethod" | "challenge", unknown>>;

export type AuthorizedUser = {
    id: string;
    email: string | null;
    name: string | null;
    image: string | null;
};

function normalizeLoginOtpMethod(value: unknown): LoginOtpMethod | null {
    if (typeof value !== "string") {
        return null;
    }

    return LOGIN_OTP_METHODS.includes(value as LoginOtpMethod)
        ? (value as LoginOtpMethod)
        : null;
}

/**
 * Credentials-provider `authorize` logic.
 *
 * This function is reachable through NextAuth's native callback endpoint as well
 * as the app's own `/api/auth/login` and `/api/auth/2fa/verify` routes, so every
 * protection that matters must live here rather than in the wrapping routes:
 *
 * - The OTP step is only accepted together with a login challenge that was
 *   issued after a successful password verification (see `login-challenge.ts`).
 *   Failed OTP attempts burn the challenge, capping guesses per login.
 * - The password step honours account lockouts and a per-account rate limit.
 */
export async function authorizeCredentials(credentials: CredentialsInput | undefined): Promise<AuthorizedUser | null> {
    const emailRaw = credentials?.email;
    const password = credentials?.password;
    const otp = credentials?.otp;
    const challenge = credentials?.challenge;
    const otpMethod = normalizeLoginOtpMethod(credentials?.otpMethod);

    if (typeof emailRaw !== "string") return null;

    const email = normalizeEmail(emailRaw);
    const user = await prisma.user.findUnique({
        where: { email },
        select: {
            id: true,
            email: true,
            name: true,
            image: true,
            passwordHash: true,
            emailVerified: true,
            twoFactorEmailEnabled: true,
            twoFactorTotpEnabled: true,
            totpSecretEnc: true,
            twoFactorEnabled: true,
            role: true,
            lockUntil: true,
        },
    });

    if (!user?.passwordHash) return null;

    if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.emailVerified) {
        return null;
    }

    if (user.lockUntil && user.lockUntil > new Date()) {
        return null;
    }

    const authorizedUser: AuthorizedUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
    };

    if (typeof otp === "string" && otp.length > 0) {
        if (typeof challenge !== "string" || challenge.length === 0) {
            return null;
        }
        if (!(await verifyLoginChallenge(user.id, challenge))) {
            return null;
        }

        const verified = await verifySecondFactor(user, otp, otpMethod);
        if (!verified) {
            await recordLoginChallengeFailure(user.id);
            return null;
        }

        await consumeLoginChallenge(user.id);
        return authorizedUser;
    }

    const { allowed } = await rateLimit(`authorize:password:${user.id}`, { limit: 10, windowMs: 60_000 });
    if (!allowed) return null;

    if (typeof password !== "string") return null;
    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) return null;
    if (
        canAccessSuperAdminPanel(user.role) ||
        user.twoFactorEmailEnabled ||
        user.twoFactorTotpEnabled ||
        process.env.REQUIRE_2FA === "true"
    ) {
        return null;
    }

    return authorizedUser;
}

type SecondFactorUser = {
    id: string;
    role: string;
    twoFactorEmailEnabled: boolean;
    twoFactorTotpEnabled: boolean;
    totpSecretEnc: string | null;
};

async function verifySecondFactor(user: SecondFactorUser, otp: string, otpMethod: LoginOtpMethod | null): Promise<boolean> {
    const totpEnabled = Boolean(user.twoFactorTotpEnabled && user.totpSecretEnc);
    const emailEnabled =
        user.twoFactorEmailEnabled ||
        ((process.env.REQUIRE_2FA === "true" || canAccessSuperAdminPanel(user.role)) && !totpEnabled);
    if (!totpEnabled && !emailEnabled) {
        return false;
    }

    if (otpMethod === "totp") {
        return totpEnabled && verifyTotpCode(user.totpSecretEnc!, otp);
    }

    if (otpMethod === "recovery_code") {
        return totpEnabled && (await verifyRecoveryCode(user.id, otp));
    }

    if (otpMethod === "email") {
        // Attempts are bounded by the login challenge; the wrapping route applies its own limit.
        return emailEnabled && (await verifyEmailOtp(user.id, otp, "LOGIN", { skipRateLimit: true }));
    }

    // Legacy callers without an explicit method: try every configured factor.
    if (totpEnabled) {
        if (verifyTotpCode(user.totpSecretEnc!, otp)) {
            return true;
        }
        if (await verifyRecoveryCode(user.id, otp)) {
            return true;
        }
    }

    if (!emailEnabled) {
        return false;
    }

    return verifyEmailOtp(user.id, otp, "LOGIN");
}

function verifyTotpCode(totpSecretEnc: string, otp: string): boolean {
    try {
        const secret = decryptSecret(totpSecretEnc);
        return verifyTotp(otp, secret);
    } catch {
        return false;
    }
}
