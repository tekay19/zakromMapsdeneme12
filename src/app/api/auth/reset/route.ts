import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth/tokens";
import { hashPassword } from "@/lib/auth/password";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { rateLimit } from "@/lib/auth/rate-limit";
import { isStrongPassword } from "@/lib/auth/validation";
import { logAuditEvent } from "@/lib/auth/audit";
import { jsonBadRequest, jsonRateLimited } from "@/lib/api/responses";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";

export async function POST(req: Request) {
    const clientId = getClientId(req);
    const userAgent = getUserAgent(req);
    const { allowed, retryAfter } = await rateLimit(`reset:${clientId}`, { limit: 5, windowMs: 60_000 });
    if (!allowed) {
        return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
    }

    let body: { token?: string; password?: string };
    try {
        body = await req.json();
    } catch {
        return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
    }

    const token = body.token ?? "";
    const password = body.password ?? "";
    if (!token || !isStrongPassword(password)) {
        return jsonBadRequest("Gecersiz istek.", "INVALID_RESET_REQUEST");
    }

    const tokenHash = hashToken(token);
    const passwordHash = await hashPassword(password);

    // Atomik: sadece token varsa, kullanilmamissa ve suresi dolmamissa guncelle.
    // Bu, ayni token ile esanli iki istegin ikisinin de basarili olmasini engeller.
    const updateResult = await prisma.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expires: { gt: new Date() } },
        data: { usedAt: new Date() },
    });

    if (updateResult.count === 0) {
        return jsonBadRequest("Sifirlama linki gecersiz veya suresi dolmus.", "INVALID_RESET_TOKEN");
    }

    const resetToken = await prisma.passwordResetToken.findUnique({
        where: { tokenHash },
        select: { userId: true },
    });

    if (!resetToken) {
        return jsonBadRequest("Sifirlama linki gecersiz.", "INVALID_RESET_TOKEN");
    }

    await prisma.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash },
    });
    await invalidateUserSessions(resetToken.userId, { rotateSessionNonce: true });
    await logAuditEvent({
        userId: resetToken.userId,
        action: "PASSWORD_RESET_SUCCESS",
        ip: clientId,
        userAgent,
    });

    return NextResponse.json({ ok: true, message: "Sifreniz guncellendi." });
}
