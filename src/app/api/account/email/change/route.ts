import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  jsonBadRequest,
  jsonConflict,
  jsonError,
  jsonNotFound,
  jsonRateLimited,
  jsonUnauthorized,
} from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { sendEmailChangeEmail } from "@/lib/auth/email";
import { issueEmailOtp, verifyEmailOtp } from "@/lib/auth/email-otp";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getAppUrl, getClientId, getUserAgent } from "@/lib/auth/request";
import { generateToken } from "@/lib/auth/tokens";
import { verifyTotp } from "@/lib/auth/totp";
import { isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`email:change:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { newEmail?: string; password?: string; otp?: string };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  const newEmailRaw = body.newEmail ?? "";
  const newEmail = normalizeEmail(newEmailRaw);
  if (!isValidEmail(newEmail)) {
    return jsonBadRequest("Gecersiz e-posta adresi.", "INVALID_EMAIL");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      passwordHash: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: true,
      totpSecretEnc: true,
    },
  });

  if (!user) {
    return jsonNotFound("Kullanici bulunamadi.", "USER_NOT_FOUND");
  }

  if (user.email && normalizeEmail(user.email) === newEmail) {
    return jsonBadRequest("Yeni e-posta mevcut ile ayni.", "EMAIL_UNCHANGED");
  }

  const existing = await prisma.user.findUnique({ where: { email: newEmail } });
  if (existing) {
    return jsonConflict("Bu e-posta zaten kayitli.", "EMAIL_ALREADY_EXISTS");
  }

  let verified = false;
  if (user.passwordHash && body.password) {
    verified = await verifyPassword(body.password, user.passwordHash);
    if (!verified) {
      return jsonError({
        status: 401,
        code: "INVALID_CURRENT_PASSWORD",
        message: "Mevcut sifre hatali.",
      });
    }
  } else if (body.otp) {
    const otp = body.otp;
    if (user.twoFactorTotpEnabled && user.totpSecretEnc) {
      try {
        const secret = decryptSecret(user.totpSecretEnc);
        if (verifyTotp(otp, secret)) {
          verified = true;
        }
      } catch {
        // Fall back to email OTP verification.
      }
    }
    if (!verified && user.twoFactorEmailEnabled) {
      verified = await verifyEmailOtp(userId, otp);
    }
    if (!verified) {
      return jsonError({
        status: 401,
        code: "INVALID_VERIFICATION_CODE",
        message: "Dogrulama kodu hatali.",
      });
    }
  } else if (!user.passwordHash && (user.twoFactorTotpEnabled || user.twoFactorEmailEnabled)) {
    const methods: Array<"email" | "totp"> = [];
    if (user.twoFactorTotpEnabled && user.totpSecretEnc) {
      methods.push("totp");
    }
    if (user.twoFactorEmailEnabled && user.email) {
      await issueEmailOtp(userId, user.email);
      methods.push("email");
    }
    return NextResponse.json({ ok: true, requiresTwoFactor: true, methods });
  } else if (!user.passwordHash) {
    return jsonBadRequest("Once bir sifre belirleyin veya 2FA etkinlestirin.", "PASSWORD_OR_2FA_REQUIRED");
  }

  if (!verified) {
    return jsonError({
      status: 401,
      code: user.passwordHash ? "CURRENT_PASSWORD_REQUIRED" : "VERIFICATION_REQUIRED",
      message: user.passwordHash ? "Mevcut sifre gerekli." : "Dogrulama gerekli.",
    });
  }

  await prisma.emailChangeToken.deleteMany({ where: { userId } });
  const { token, tokenHash } = generateToken();
  await prisma.emailChangeToken.create({
    data: {
      userId,
      newEmail,
      tokenHash,
      expires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  const verifyUrl = `${getAppUrl()}/api/account/email/verify?token=${encodeURIComponent(token)}`;
  await sendEmailChangeEmail(newEmail, verifyUrl);
  await logAuditEvent({
    userId,
    action: "EMAIL_CHANGE_REQUESTED",
    ip: clientId,
    userAgent,
    metadata: { newEmail },
  });

  return NextResponse.json({ ok: true, message: "Yeni e-posta adresine dogrulama gonderildi." });
}
