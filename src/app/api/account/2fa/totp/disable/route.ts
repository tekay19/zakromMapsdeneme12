import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`2fa:totp:disable:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEmailEnabled: true },
  });

  if (process.env.REQUIRE_2FA === "true" && !user?.twoFactorEmailEnabled) {
    return jsonBadRequest("Global 2FA zorunlu. E-posta 2FA acik olmali.", "EMAIL_2FA_REQUIRED");
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      totpSecretEnc: null,
      twoFactorTotpEnabled: false,
      twoFactorEnabled: Boolean(user?.twoFactorEmailEnabled),
    },
  });

  await logAuditEvent({
    userId,
    action: "2FA_TOTP_DISABLED",
    ip: clientId,
    userAgent,
  });

  return NextResponse.json({ ok: true });
}
