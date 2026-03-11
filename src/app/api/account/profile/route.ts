import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { logAuditEvent } from "@/lib/auth/audit";

async function getAuthenticatedUserId() {
    const session = await auth();
    const userId = session?.user?.id;
    return userId ?? null;
}

export async function GET(req: Request) {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
        return NextResponse.json({ ok: false, message: "Yetkisiz." }, { status: 401 });
    }

    const { allowed, retryAfter } = await rateLimit(`profile:get:${userId}`, { limit: 30, windowMs: 60_000 });
    if (!allowed) {
        return NextResponse.json(
            { ok: false, message: "Cok fazla deneme. Lutfen biraz sonra tekrar deneyin." },
            { status: 429, headers: { "Retry-After": `${retryAfter}` } }
        );
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            name: true,
            email: true,
            emailVerified: true,
            createdAt: true,
            lastLoginAt: true,
            lastLoginIp: true,
            twoFactorEnabled: true,
            twoFactorEmailEnabled: true,
            twoFactorTotpEnabled: true,
            passwordHash: true,
        },
    });

    if (!user) {
        return NextResponse.json({ ok: false, message: "Kullanici bulunamadi." }, { status: 404 });
    }

    return NextResponse.json({
        ok: true,
        profile: {
            name: user.name,
            email: user.email,
            emailVerified: user.emailVerified,
            createdAt: user.createdAt,
            lastLoginAt: user.lastLoginAt,
            lastLoginIp: user.lastLoginIp,
            twoFactorEnabled: user.twoFactorEnabled,
            twoFactorEmailEnabled: user.twoFactorEmailEnabled,
            twoFactorTotpEnabled: user.twoFactorTotpEnabled,
            hasPassword: Boolean(user.passwordHash),
        },
    });
}

async function handleProfileUpdate(req: Request) {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
        return NextResponse.json({ ok: false, message: "Yetkisiz." }, { status: 401 });
    }

    const clientId = getClientId(req);
    const userAgent = getUserAgent(req);
    const { allowed, retryAfter } = await rateLimit(`profile:${userId}`, { limit: 10, windowMs: 60_000 });
    if (!allowed) {
        return NextResponse.json(
            { ok: false, message: "Cok fazla deneme. Lutfen biraz sonra tekrar deneyin." },
            { status: 429, headers: { "Retry-After": `${retryAfter}` } }
        );
    }

    let body: { name?: string };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ ok: false, message: "Gecersiz istek." }, { status: 400 });
    }

    const name = (body.name ?? "").trim();
    if (name.length > 80) {
        return NextResponse.json({ ok: false, message: "Isim cok uzun." }, { status: 400 });
    }

    await prisma.user.update({
        where: { id: userId },
        data: { name: name || null },
    });

    await logAuditEvent({
        userId,
        action: "PROFILE_UPDATED",
        ip: clientId,
        userAgent,
        metadata: { fields: ["name"] },
    });

    return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
    return handleProfileUpdate(req);
}

export async function PUT(req: Request) {
    return handleProfileUpdate(req);
}
