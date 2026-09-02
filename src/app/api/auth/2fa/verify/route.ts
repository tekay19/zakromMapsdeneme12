import { NextResponse } from "next/server";
import { AuthError } from "next-auth";

import { signIn } from "@/auth";
import { getPostLoginRedirectPath } from "@/lib/admin/access";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { rateLimit } from "@/lib/auth/rate-limit";
import { isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";
import { sendLoginAlertEmail } from "@/lib/auth/email";
import { jsonBadRequest, jsonError, jsonRateLimited } from "@/lib/api/responses";
import { issueNewSessionNonce } from "@/lib/auth/session-lifecycle";
import { resolveSafeRedirect } from "@/lib/auth/redirect";
import { OtpRateLimitError } from "@/lib/auth/email-otp";

const LOGIN_2FA_METHODS = ["email", "totp", "recovery_code"] as const;

type LoginTwoFactorMethod = (typeof LOGIN_2FA_METHODS)[number];

function normalizeLoginTwoFactorMethod(value: unknown): LoginTwoFactorMethod | null {
    if (typeof value !== "string") {
        return null;
    }

    return LOGIN_2FA_METHODS.includes(value as LoginTwoFactorMethod)
        ? (value as LoginTwoFactorMethod)
        : null;
}

export async function POST(req: Request) {
    try {
        const clientId = getClientId(req);
        const userAgent = getUserAgent(req);
        const { allowed, retryAfter } = await rateLimit(`2fa:${clientId}`, { limit: 5, windowMs: 60_000 });
        if (!allowed) {
            return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
        }

        let body: { email?: string; code?: string; callbackUrl?: string; method?: string; challenge?: string };
        try {
            body = await req.json();
        } catch {
            return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
        }

        const emailRaw = body.email ?? "";
        const code = body.code ?? "";
        const challenge = typeof body.challenge === "string" ? body.challenge : "";
        const email = normalizeEmail(emailRaw);
        const method = normalizeLoginTwoFactorMethod(body.method);

        if (!isValidEmail(email) || !code) {
            return jsonBadRequest("Gecersiz kod.", "INVALID_2FA_CODE");
        }

        if (!challenge) {
            return jsonBadRequest("Oturum dogrulama adimi eksik. Lutfen tekrar giris yapin.", "LOGIN_CHALLENGE_REQUIRED");
        }

        if (body.method !== undefined && !method) {
            return jsonBadRequest("Gecersiz dogrulama yontemi.", "INVALID_2FA_METHOD");
        }

        const emailLimit = await rateLimit(`2fa:email:${email}`, { limit: 5, windowMs: 60_000 });
        if (!emailLimit.allowed) {
            return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", emailLimit.retryAfter);
        }

        const user = await prisma.user.findUnique({
            where: { email },
            select: {
                id: true,
                failedLoginCount: true,
                lockUntil: true,
                lastLoginIp: true,
                lastLoginUserAgent: true,
                role: true,
            },
        });

        if (user?.lockUntil && user.lockUntil > new Date()) {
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

        try {
            const defaultRedirect = getPostLoginRedirectPath(user?.role);
            const redirectTarget = resolveSafeRedirect(body.callbackUrl, defaultRedirect);
            if (user?.id) {
                await issueNewSessionNonce(user.id);
            }

            if (method === "email" && user?.id) {
                const otpLimit = await rateLimit(`otp:verify:LOGIN:${user.id}`, { limit: 5, windowMs: 300_000 });
                if (!otpLimit.allowed) {
                    return jsonRateLimited(
                        "Cok fazla basarisiz deneme. Lutfen 5 dakika sonra tekrar deneyin.",
                        otpLimit.retryAfter,
                        "OTP_VERIFY_RATE_LIMITED"
                    );
                }
            }

            const redirectUrl = await signIn("credentials", {
                email,
                otp: code,
                otpMethod: method ?? undefined,
                challenge,
                redirect: false,
                redirectTo: redirectTarget,
            });
            const redirectValue = typeof redirectUrl === "string" ? redirectUrl : redirectTarget;
            if (redirectValue.includes("error=")) {
                return jsonError({ status: 401, code: "INVALID_2FA_CODE", message: "Kod hatali veya suresi dolmus." });
            }
            if (user?.id) {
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
                    action: "LOGIN_2FA_SUCCESS",
                    ip: clientId,
                    userAgent,
                });
            }
            return NextResponse.json({ ok: true, redirectUrl: redirectValue });
        } catch (error) {
            if (error instanceof OtpRateLimitError) {
                return jsonRateLimited(error.message, error.retryAfter, error.code);
            }

            if (error instanceof AuthError) {
                if (user?.id) {
                    const nextCount = (user.failedLoginCount ?? 0) + 1;
                    const shouldLock = nextCount >= 5;
                    await prisma.user.update({
                        where: { id: user.id },
                        data: {
                            failedLoginCount: nextCount,
                            lockUntil: shouldLock ? new Date(Date.now() + 15 * 60 * 1000) : undefined,
                        },
                    });
                    await logAuditEvent({
                        userId: user.id,
                        action: "LOGIN_2FA_FAILED",
                        ip: clientId,
                        userAgent,
                        metadata: {
                            failedLoginCount: nextCount,
                            locked: shouldLock,
                        },
                    });
                }
                return jsonError({ status: 401, code: "INVALID_2FA_CODE", message: "Kod hatali veya suresi dolmus." });
            }
            throw error;
        }
    } catch (error) {
        console.error("[auth/2fa/verify] unexpected error", error);
        return jsonError({
            status: 500,
            code: "LOGIN_2FA_INTERNAL_ERROR",
            message: "Iki adimli dogrulama sirasinda beklenmeyen bir hata olustu.",
        });
    }
}
