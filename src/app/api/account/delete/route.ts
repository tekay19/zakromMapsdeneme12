import { NextResponse } from "next/server";

import { auth } from "@/auth";
import {
  jsonBadRequest,
  jsonError,
  jsonNotFound,
  jsonRateLimited,
  jsonUnauthorized,
} from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { issueEmailOtp, verifyEmailOtp } from "@/lib/auth/email-otp";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getClientId, getUserAgent } from "@/lib/auth/request";
import { verifyTotp } from "@/lib/auth/totp";
import { prisma } from "@/lib/prisma";

async function handleAccountDelete(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const clientId = getClientId(req);
  const userAgent = getUserAgent(req);
  const { allowed, retryAfter } = await rateLimit(`account:delete:${userId}`, { limit: 3, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  let body: { confirm?: string; password?: string; otp?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return jsonBadRequest("Gecersiz istek.", "INVALID_BODY");
  }

  if (body.confirm !== "DELETE") {
    return jsonBadRequest("Onay metni hatali.", "INVALID_CONFIRMATION");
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

  const otp = body.otp ?? body.code ?? "";
  let verified = false;
  if (user.passwordHash && body.password) {
    verified = await verifyPassword(body.password, user.passwordHash);
  } else if (otp) {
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
  }

  if (!verified) {
    await logAuditEvent({
      userId,
      action: "ACCOUNT_DELETE_FAILED",
      ip: clientId,
      userAgent,
    });
    return jsonError({
      status: 401,
      code: "VERIFICATION_FAILED",
      message: "Dogrulama basarisiz.",
    });
  }

  await logAuditEvent({
    userId,
    action: "ACCOUNT_DELETE_REQUESTED",
    ip: clientId,
    userAgent,
  });

  await prisma.user.delete({ where: { id: userId } });

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  return handleAccountDelete(req);
}

export async function DELETE(req: Request) {
  return handleAccountDelete(req);
}
