import { NextResponse } from "next/server";
import { AuthError } from "next-auth";

import { signIn } from "@/auth";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { rateLimit } from "@/lib/auth/rate-limit";
import { isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";
import { sendLoginAlertEmail } from "@/lib/auth/email";
import { jsonBadRequest, jsonError, jsonRateLimited } from "@/lib/api/responses";

export async function POST(req: Request) {
    const clientId = getClientId(req);
    const userAgent = getUserAgent(req);
    const { allowed, retryAfter } = await rateLimit(`2fa:${clientId}`, { limit: 5, windowMs: 60_000 });
    if (!allowed) {
        return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
    }

    let body: { email?: string; code?: string };
    try {
        body = await req.json();
    } catch {
        return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
    }

    const emailRaw = body.email ?? "";
    const code = body.code ?? "";
    const email = normalizeEmail(emailRaw);

    if (!isValidEmail(email) || !code) {
        return jsonBadRequest("Gecersiz kod.", "INVALID_2FA_CODE");
    }

    const emailLimit = await rateLimit(`2fa:email:${email}`, { limit: 5, windowMs: 60_000 });
    if (!emailLimit.allowed) {
        return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", emailLimit.retryAfter);
    }

    const user = await prisma.user.findUnique({
        where: { email },
        select: {
            id: true,
            lastLoginIp: true,
            lastLoginUserAgent: true,
            role: true,
        },
    });

    try {
        const isAdmin = user?.role === "SUPER_ADMIN";
        const defaultRedirect = isAdmin ? "/admin" : "/dashboard";

        const redirectUrl = await signIn("credentials", {
            email,
            otp: code,
            redirect: false,
            redirectTo: defaultRedirect,
        });
        const redirectValue = typeof redirectUrl === "string" ? redirectUrl : defaultRedirect;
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
        if (error instanceof AuthError) {
            if (user?.id) {
                await logAuditEvent({
                    userId: user.id,
                    action: "LOGIN_2FA_FAILED",
                    ip: clientId,
                    userAgent,
                });
            }
            return jsonError({ status: 401, code: "INVALID_2FA_CODE", message: "Kod hatali veya suresi dolmus." });
        }
        throw error;
    }
}
