import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import authConfig from "./auth.config";
import { authorizeCredentials } from "@/lib/auth/authorize-credentials";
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
                challenge: { label: "Login Challenge", type: "text" },
            },
            authorize: (credentials) => authorizeCredentials(credentials),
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
