import { NextResponse } from "next/server";

import { auth } from "@/auth";
import { jsonBadRequest, jsonError, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { encryptSecret } from "@/lib/auth/encryption";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { verifyTotp } from "@/lib/auth/totp";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`2fa:totp:verify:${userId}`, { limit: 8, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { secret?: string; code?: string; token?: string };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  const secret = body.secret ?? "";
  const code = (body.code ?? body.token ?? "").trim();
  if (!secret || !code) {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  const isValid = verifyTotp(code, secret);
  if (!isValid) {
    return jsonBadRequest("Kod dogrulanamadi.", "INVALID_TOTP_CODE");
  }

  let encryptedSecret: string;
  try {
    encryptedSecret = encryptSecret(secret);
  } catch {
    return jsonError({
      status: 500,
      code: "TOTP_ENCRYPTION_KEY_MISSING",
      message: "TOTP sifreleme anahtari eksik.",
    });
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      totpSecretEnc: encryptedSecret,
      twoFactorTotpEnabled: true,
      twoFactorEnabled: true,
    },
  });

  await logAuditEvent({
    userId,
    action: "2FA_TOTP_ENABLED",
    ip: clientId,
    userAgent,
  });

  return NextResponse.json({ ok: true });
}
