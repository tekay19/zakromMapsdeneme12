import { NextResponse } from "next/server";
import { AuthError } from "next-auth";

import { signIn } from "@/auth";
import { getPostLoginRedirectPath } from "@/lib/admin/access";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { rateLimit } from "@/lib/auth/rate-limit";
import { isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import { issueEmailOtp, OtpRateLimitError } from "@/lib/auth/email-otp";
import { logAuditEvent } from "@/lib/auth/audit";
import { sendLoginAlertEmail } from "@/lib/auth/email";
import { jsonBadRequest, jsonError, jsonForbidden, jsonRateLimited } from "@/lib/api/responses";
import { issueNewSessionNonce } from "@/lib/auth/session-lifecycle";
import { resolveSafeRedirect } from "@/lib/auth/redirect";
import { issueLoginChallenge } from "@/lib/auth/login-challenge";

function parseRateLimitLimit(rawValue: string | undefined, fallback: number) {
    const parsed = Number(rawValue);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function resolveLoginRateLimits(email: string) {
    return {
        clientLimit: parseRateLimitLimit(process.env.AUTH_LOGIN_RATE_LIMIT_PER_IP, 8),
        emailLimit: parseRateLimitLimit(process.env.AUTH_LOGIN_RATE_LIMIT_PER_EMAIL, 5),
    };
}

export async function POST(req: Request) {
    try {
        const clientId = getClientId(req);
        const userAgent = getUserAgent(req);

        let body: { email?: string; password?: string; callbackUrl?: string };
        try {
            body = await req.json();
        } catch {
            return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
        }

        const emailRaw = body.email ?? "";
        const password = body.password ?? "";
        const email = normalizeEmail(emailRaw);
        const { clientLimit, emailLimit } = resolveLoginRateLimits(email);

        const clientLimitResult = await rateLimit(`login:${clientId}`, { limit: clientLimit, windowMs: 60_000 });
        if (!clientLimitResult.allowed) {
            return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", clientLimitResult.retryAfter);
        }

        if (!isValidEmail(email) || !password) {
            return jsonBadRequest("Gecersiz kimlik bilgileri.", "INVALID_CREDENTIALS");
        }

        const emailLimitResult = await rateLimit(`login:email:${email}`, { limit: emailLimit, windowMs: 60_000 });
        if (!emailLimitResult.allowed) {
            return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", emailLimitResult.retryAfter);
        }

        const user = await prisma.user.findUnique({
            where: { email },
            select: {
                id: true,
                emailVerified: true,
                passwordHash: true,
                twoFactorEmailEnabled: true,
                twoFactorTotpEnabled: true,
                totpSecretEnc: true,
                failedLoginCount: true,
                lockUntil: true,
                lastLoginIp: true,
                lastLoginUserAgent: true,
                role: true,
            },
        });

        if (!user?.passwordHash) {
            await logAuditEvent({
                action: "LOGIN_FAILED",
                ip: clientId,
                userAgent,
                metadata: { reason: "user_not_found" },
            });
            return jsonError({ status: 401, code: "INVALID_CREDENTIALS", message: "E-posta veya sifre hatali." });
        }

        if (user.lockUntil && user.lockUntil > new Date()) {
            await logAuditEvent({
                userId: user.id,
                action: "LOGIN_BLOCKED_LOCKED",
                ip: clientId,
                userAgent,
                metadata: { lockUntil: user.lockUntil.toISOString() },
            });
            return jsonError({
                status: 423,
                code: "ACCOUNT_LOCKED",
                message: "Hesap gecici olarak kilitlendi. Lutfen biraz sonra tekrar deneyin.",
            });
        }

        const passwordValid = await verifyPassword(password, user.passwordHash);
        if (!passwordValid) {
            const nextCount = user.failedLoginCount + 1;
            const shouldLock = nextCount >= 5;
            const lockUntil = shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : user.lockUntil ?? null;
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    failedLoginCount: nextCount,
                    lockUntil,
                },
            });
            await logAuditEvent({
                userId: user.id,
                action: "LOGIN_FAILED",
                ip: clientId,
                userAgent,
                metadata: {
                    reason: "bad_password",
                    failedLoginCount: nextCount,
                    lockUntil: lockUntil?.toISOString() ?? null,
                },
            });
            return jsonError({ status: 401, code: "INVALID_CREDENTIALS", message: "E-posta veya sifre hatali." });
        }

        if (process.env.REQUIRE_EMAIL_VERIFICATION === "true" && !user.emailVerified) {
            await logAuditEvent({
                userId: user.id,
                action: "LOGIN_BLOCKED_UNVERIFIED",
                ip: clientId,
                userAgent,
            });
            return jsonForbidden("Giris basarisiz veya e-posta dogrulanmamis.", "EMAIL_NOT_VERIFIED");
        }

        const requireTwoFactor =
            process.env.REQUIRE_2FA === "true" ||
            user.role === "SUPER_ADMIN" ||
            user.twoFactorEmailEnabled ||
            user.twoFactorTotpEnabled;
        if (requireTwoFactor) {
            const methods: Array<"email" | "totp" | "recovery_code"> = [];
            const hasTotp = user.twoFactorTotpEnabled && user.totpSecretEnc;
            if (hasTotp) {
                methods.push("totp");
                methods.push("recovery_code");
            }
            const shouldUseEmail =
                user.twoFactorEmailEnabled ||
                ((process.env.REQUIRE_2FA === "true" || user.role === "SUPER_ADMIN") && !hasTotp);

            if (!hasTotp && !shouldUseEmail && user.role === "SUPER_ADMIN") {
                await logAuditEvent({
                    userId: user.id,
                    action: "LOGIN_BLOCKED_SUPER_ADMIN_2FA_REQUIRED",
                    ip: clientId,
                    userAgent,
                    result: "blocked",
                });
                return jsonForbidden("Super Admin girisi icin 2FA zorunludur.", "SUPER_ADMIN_2FA_REQUIRED");
            }

            if (shouldUseEmail) {
                try {
                    await issueEmailOtp(user.id, email, 10, "LOGIN");
                } catch (error) {
                    if (error instanceof OtpRateLimitError) {
                        await logAuditEvent({
                            userId: user.id,
                            action: "LOGIN_2FA_RATE_LIMITED",
                            ip: clientId,
                            userAgent,
                            metadata: {
                                code: error.code,
                                retryAfter: error.retryAfter ?? null,
                            },
                        });
                        return jsonRateLimited(error.message, error.retryAfter, error.code);
                    }

                    throw error;
                }
                methods.push("email");
            }
            await logAuditEvent({
                userId: user.id,
                action: "LOGIN_2FA_REQUIRED",
                ip: clientId,
                userAgent,
            });
            await prisma.user.update({
                where: { id: user.id },
                data: { failedLoginCount: 0, lockUntil: null },
            });
            // The challenge proves to the credentials provider that the password step succeeded.
            const challenge = await issueLoginChallenge(user.id);
            return NextResponse.json({ ok: true, requiresTwoFactor: true, methods, challenge });
        }

        try {
            const defaultRedirect = getPostLoginRedirectPath(user.role);
            const redirectTarget = resolveSafeRedirect(body.callbackUrl, defaultRedirect);
            await issueNewSessionNonce(user.id);

            const redirectUrl = await signIn("credentials", {
                email,
                password,
                redirect: false,
                redirectTo: redirectTarget,
            });
            const redirectValue = typeof redirectUrl === "string" ? redirectUrl : redirectTarget;
            if (redirectValue.includes("error=")) {
                return jsonError({ status: 401, code: "INVALID_CREDENTIALS", message: "E-posta veya sifre hatali." });
            }
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    failedLoginCount: 0,
                    lockUntil: null,
                    lastLoginAt: new Date(),
                    lastLoginIp: clientId,
                    lastLoginUserAgent: userAgent,
                },
            });
            if (user.lastLoginIp && user.lastLoginIp !== clientId) {
                await logAuditEvent({
                    userId: user.id,
                    action: "ANOMALY_NEW_IP",
                    ip: clientId,
                    userAgent,
                    metadata: { previousIp: user.lastLoginIp },
                });
                const timeStr = new Date().toLocaleString("tr-TR");
                await sendLoginAlertEmail(email, clientId, timeStr).catch(() => {});
            }
            if (user.lastLoginUserAgent && user.lastLoginUserAgent !== userAgent) {
                await logAuditEvent({
                    userId: user.id,
                    action: "ANOMALY_NEW_USER_AGENT",
                    ip: clientId,
                    userAgent,
                    metadata: { previousUserAgent: user.lastLoginUserAgent },
                });
            }
            await logAuditEvent({
                userId: user.id,
                action: "LOGIN_SUCCESS",
                ip: clientId,
                userAgent,
            });
            return NextResponse.json({ ok: true, redirectUrl: redirectValue });
        } catch (error) {
            if (error instanceof AuthError) {
                await logAuditEvent({
                    userId: user.id,
                    action: "LOGIN_FAILED",
                    ip: clientId,
                    userAgent,
                    metadata: { reason: "auth_error" },
                });
                return jsonError({ status: 401, code: "INVALID_CREDENTIALS", message: "E-posta veya sifre hatali." });
            }
            throw error;
        }
    } catch (error) {
        console.error("[auth/login] unexpected error", error);
        return jsonError({
            status: 500,
            code: "LOGIN_INTERNAL_ERROR",
            message: "Giris sirasinda beklenmeyen bir hata olustu.",
        });
    }
}
