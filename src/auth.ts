import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import authConfig from "./auth.config";
import { normalizeEmail } from "@/lib/auth/validation";
import { verifyPassword } from "@/lib/auth/password";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyTotp } from "@/lib/auth/totp";
import { verifyEmailOtp } from "@/lib/auth/email-otp";
import { verifyRecoveryCode } from "@/lib/auth/recovery-code";
import { cookies } from "next/headers";
import {
    IMPERSONATION_COOKIE_ALIASES,
    isImpersonationSessionValid,
    verifyImpersonationToken,
} from "@/lib/auth/impersonation";
import { canAccessSuperAdminPanel } from "@/lib/admin/access";
import { serializeJwtValidFrom } from "@/lib/auth/session-lifecycle";
import {
    getTwoFactorStateSyncPatch,
    hasEnabledTwoFactor,
} from "@/lib/auth/two-factor";

const LOGIN_OTP_METHODS = ["email", "totp", "recovery_code"] as const;

type LoginOtpMethod = (typeof LOGIN_OTP_METHODS)[number];

function normalizeLoginOtpMethod(value: unknown): LoginOtpMethod | null {
    if (typeof value !== "string") {
        return null;
    }

    return LOGIN_OTP_METHODS.includes(value as LoginOtpMethod)
        ? (value as LoginOtpMethod)
        : null;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
    adapter: PrismaAdapter(prisma),
    ...authConfig,
    providers: [
        ...(authConfig.providers ?? []),
        Credentials({
            name: "Credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
                otp: { label: "OTP", type: "text" },
                otpMethod: { label: "OTP Method", type: "text" },
            },
            async authorize(credentials) {
                const emailRaw = credentials?.email;
                const password = credentials?.password;
                const otp = credentials?.otp;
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
                    },
                });

                if (!user?.passwordHash) return null;

                if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.emailVerified) {
                    return null;
                }

                const authorizedUser = {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    image: user.image,
                };

                if (typeof otp === "string" && otp.length > 0) {
                    const totpEnabled = user.twoFactorTotpEnabled && user.totpSecretEnc;
                    const emailEnabled =
                        user.twoFactorEmailEnabled ||
                        ((process.env.REQUIRE_2FA === "true" || canAccessSuperAdminPanel(user.role)) && !totpEnabled);
                    if (!totpEnabled && !emailEnabled) {
                        return null;
                    }

                    if (otpMethod === "totp") {
                        if (!totpEnabled) {
                            return null;
                        }

                        try {
                            const secret = decryptSecret(user.totpSecretEnc!);
                            const valid = verifyTotp(otp, secret);
                            return valid ? authorizedUser : null;
                        } catch {
                            return null;
                        }
                    }

                    if (otpMethod === "recovery_code") {
                        if (!totpEnabled) {
                            return null;
                        }

                        const validRecoveryCode = await verifyRecoveryCode(user.id, otp);
                        return validRecoveryCode ? authorizedUser : null;
                    }

                    if (otpMethod === "email") {
                        if (!emailEnabled) {
                            return null;
                        }

                        const validEmailOtp = await verifyEmailOtp(user.id, otp, "LOGIN", {
                            skipRateLimit: true,
                        });
                        return validEmailOtp ? authorizedUser : null;
                    }

                    if (totpEnabled) {
                        try {
                            const secret = decryptSecret(user.totpSecretEnc!);
                            if (verifyTotp(otp, secret)) {
                                return authorizedUser;
                            }
                        } catch {
                            // Keep trying configured fallbacks for legacy callers.
                        }

                        const validRecoveryCode = await verifyRecoveryCode(user.id, otp);
                        if (validRecoveryCode) {
                            return authorizedUser;
                        }
                    }

                    if (!emailEnabled) {
                        return null;
                    }

                    const validEmailOtp = await verifyEmailOtp(user.id, otp, "LOGIN");
                    if (!validEmailOtp) return null;
                } else {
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
                }

                return authorizedUser;
            },
        }),
    ],
    pages: {
        signIn: "/auth/signin",
    },
    callbacks: {
        ...authConfig.callbacks,
        async signIn({ user, account, profile }) {
            if (
                process.env.REQUIRE_EMAIL_VERIFICATION === "true" &&
                account?.provider &&
                account.provider !== "credentials"
            ) {
                if (!user?.email) return false;
                const dbUser = await prisma.user.findUnique({
                    where: { email: user.email },
                    select: { emailVerified: true },
                });
                if (!dbUser?.emailVerified) {
                    const isVerified = Boolean((profile as { email_verified?: boolean } | null)?.email_verified);
                    if (isVerified) {
                        await prisma.user.update({
                            where: { email: user.email },
                            data: { emailVerified: new Date() },
                        });
                        return true;
                    }
                    return false;
                }
            }
            return true;
        },
        async jwt({ token, user }) {
            if (user) {
                token.id = user.id;
            }
            if (token.id) {
                const dbUser = await prisma.user.findUnique({
                    where: { id: token.id as string },
                    select: {
                        credits: true,
                        subscriptionTier: true,
                        role: true,
                        banned: true,
                        jwtValidFrom: true,
                        sessionNonce: true,
                        twoFactorEnabled: true,
                        twoFactorEmailEnabled: true,
                        twoFactorTotpEnabled: true,
                    }
                });

                if (!dbUser) return {};

                const twoFactorPatch = getTwoFactorStateSyncPatch(dbUser);
                if (twoFactorPatch) {
                    await prisma.user.update({
                        where: { id: token.id as string },
                        data: twoFactorPatch,
                    });
                    Object.assign(dbUser, twoFactorPatch);
                }

                if (token.sessionNonce && dbUser.sessionNonce && token.sessionNonce !== dbUser.sessionNonce) {
                    return {};
                }

                if (dbUser.jwtValidFrom && token.iat) {
                    const validFromSecs = Math.floor(dbUser.jwtValidFrom.getTime() / 1000);
                    // NextAuth `iat` may trail by up to 1s due to ms→s rounding
                    if ((token.iat as number) < validFromSecs - 1) {
                        return {}; // Invalidates token
                    }
                }

                if (dbUser.banned) return {};
                if (canAccessSuperAdminPanel(dbUser.role) && !hasEnabledTwoFactor(dbUser)) return {};

                token.credits = dbUser.credits;
                token.subscriptionTier = dbUser.subscriptionTier;
                token.role = dbUser.role;
                token.banned = dbUser.banned;
                token.sessionNonce = dbUser.sessionNonce;
                token.jwtValidFrom = serializeJwtValidFrom(dbUser.jwtValidFrom);
                token.twoFactorEnabled = hasEnabledTwoFactor(dbUser);
            }
            return token;
        },
        async session({ session, token }: any) {
            if (token && session.user) {
                session.user.id = token.id as string;
                session.user.credits = token.credits;
                session.user.subscriptionTier = token.subscriptionTier;
                session.user.banned = token.banned || false;
                session.user.actorUserId = token.id as string;
                session.user.actorRole = token.role as string | undefined;

                // --- Impersonation Check ---
                try {
                    const cookieStore = await cookies();
                    let impTokenStr = null;
                    for (const alias of IMPERSONATION_COOKIE_ALIASES) {
                        const cookie = cookieStore.get(alias);
                        if (cookie?.value) {
                            impTokenStr = cookie.value;
                            break;
                        }
                    }

                    if (impTokenStr) {
                        const impPayload = await verifyImpersonationToken(impTokenStr);
                        const activeSession =
                            typeof token.id === "string" &&
                            typeof token.role === "string" &&
                            typeof token.sessionNonce === "string" &&
                            typeof token.jwtValidFrom === "number"
                                ? {
                                    userId: token.id,
                                    role: token.role,
                                    sessionNonce: token.sessionNonce,
                                    jwtValidFrom: token.jwtValidFrom,
                                }
                                : null;

                        if (impPayload && isImpersonationSessionValid(impPayload, activeSession) && impPayload.sub) {
                            const targetUser = await prisma.user.findUnique({
                                where: { id: impPayload.sub },
                                select: {
                                    id: true,
                                    email: true,
                                    name: true,
                                    credits: true,
                                    subscriptionTier: true,
                                    role: true,
                                    banned: true,
                                }
                            });

                            if (targetUser && !targetUser.banned) {
                                session.user.id = targetUser.id;
                                session.user.email = targetUser.email;
                                session.user.name = targetUser.name;
                                session.user.credits = targetUser.credits;
                                session.user.subscriptionTier = targetUser.subscriptionTier;
                                session.user.banned = targetUser.banned;
                                session.user.isImpersonating = true;
                                session.user.impersonatedBy = impPayload.adminUserId;
                                session.user.impersonationId = impPayload.impersonationId;
                            }
                        }
                    }
                } catch (error) {
                    console.error("Impersonation verification failed:", error);
                }
            }
            return session;
        },
    },
});
