import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`2fa:email:${userId}`, { limit: 10, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { enabled?: boolean };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  const enabled = Boolean(body.enabled);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorTotpEnabled: true },
  });

  if (!enabled && process.env.REQUIRE_2FA === "true" && !user?.twoFactorTotpEnabled) {
    return jsonBadRequest("Global 2FA zorunlu. Once TOTP etkinlestirin.", "TOTP_REQUIRED");
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      twoFactorEmailEnabled: enabled,
      twoFactorEnabled: enabled || Boolean(user?.twoFactorTotpEnabled),
    },
  });

  await logAuditEvent({
    userId,
    action: enabled ? "2FA_EMAIL_ENABLED" : "2FA_EMAIL_DISABLED",
    ip: clientId,
    userAgent,
  });

  return NextResponse.json({ ok: true, enabled });
}
