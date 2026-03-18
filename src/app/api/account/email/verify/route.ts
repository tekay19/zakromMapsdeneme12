import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth/tokens";
import { getAppUrl, getClientId, getUserAgent } from "@/lib/auth/request";
import { rateLimit } from "@/lib/auth/rate-limit";
import { logAuditEvent } from "@/lib/auth/audit";

/**
 * GET — validates the token and redirects to a confirmation page.
 * No state change happens here (CSRF-safe).
 */
export async function GET(req: Request) {
    const url = new URL(req.url);
    const token = url.searchParams.get("token") ?? "";
    if (!token) {
        return NextResponse.redirect(`${getAppUrl()}/auth/signin?emailChanged=0`);
    }

    const tokenHash = hashToken(token);
    const change = await prisma.emailChangeToken.findUnique({
        where: { tokenHash },
    });

    if (!change || change.usedAt || change.expires < new Date()) {
        return NextResponse.redirect(`${getAppUrl()}/auth/signin?emailChanged=0`);
    }

    return NextResponse.redirect(
        `${getAppUrl()}/auth/verify-email?token=${encodeURIComponent(token)}`
    );
}

/**
 * POST — actually performs the email change.
 * Requires the token in the request body (not URL), preventing CSRF via GET.
 */
export async function POST(req: Request) {
    const clientId = getClientId(req);
    const userAgent = getUserAgent(req);
    const { allowed, retryAfter } = await rateLimit(`email:verify:${clientId}`, { limit: 10, windowMs: 60_000 });
    if (!allowed) {
        return NextResponse.json(
            { ok: false, message: "Cok fazla deneme. Lutfen biraz sonra tekrar deneyin." },
            { status: 429, headers: { "Retry-After": `${retryAfter}` } }
        );
    }

    let body: { token?: string };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ ok: false, message: "Gecersiz istek." }, { status: 400 });
    }

    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!token) {
        return NextResponse.json({ ok: false, message: "Token eksik." }, { status: 400 });
    }

    const tokenHash = hashToken(token);
    const change = await prisma.emailChangeToken.findUnique({
        where: { tokenHash },
    });

    if (!change || change.usedAt || change.expires < new Date()) {
        return NextResponse.json({ ok: false, message: "Token gecersiz veya suresi dolmus." }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email: change.newEmail } });
    if (existing && existing.id !== change.userId) {
        return NextResponse.json({ ok: false, message: "Bu email adresi baska bir hesapta kullaniliyor." }, { status: 409 });
    }

    await prisma.$transaction([
        prisma.user.update({
            where: { id: change.userId },
            data: { email: change.newEmail, emailVerified: new Date() },
        }),
        prisma.emailChangeToken.update({
            where: { tokenHash },
            data: { usedAt: new Date() },
        }),
    ]);

    await logAuditEvent({
        userId: change.userId,
        action: "EMAIL_CHANGE_VERIFIED",
        ip: clientId,
        userAgent,
        metadata: { newEmail: change.newEmail },
    });

    return NextResponse.json({ ok: true, message: "Email adresiniz guncellendi." });
}
