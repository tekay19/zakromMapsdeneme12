import { NextResponse } from "next/server";
import QRCode from "qrcode";

import { auth } from "@/auth";
import { jsonError, jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { encryptSecret } from "@/lib/auth/encryption";
import { rateLimit } from "@/lib/auth/rate-limit";
import {
  applyUserStepUpSession,
  extractUserStepUpPayload,
  requireUserStepUp,
  UserStepUpFailedError,
  UserStepUpRateLimitedError,
  UserStepUpRequiredError,
  UserStepUpUnavailableError,
  userStepUpErrorResponse,
} from "@/lib/auth/step-up";
import { generateTotpSecret, getTotpUri } from "@/lib/auth/totp";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  const email = session?.user?.email;
  if (!userId || !email) {
    return jsonUnauthorized("Yetkisiz.");
  }

  const { allowed, retryAfter } = await rateLimit(`2fa:totp:setup:${userId}`, { limit: 5, windowMs: 60_000 });
  if (!allowed) {
    return jsonRateLimited("Cok fazla deneme. Lutfen biraz sonra tekrar deneyin.", retryAfter);
  }

  const rawBody = await request.text();
  let parsedBody: unknown = null;
  if (rawBody.trim().length > 0) {
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      parsedBody = null;
    }
  }

  let stepUpResult: Awaited<ReturnType<typeof requireUserStepUp>>;
  try {
    stepUpResult = await requireUserStepUp({
      userId,
      action: "two_factor_totp_setup",
      payload: extractUserStepUpPayload(parsedBody),
      request,
    });
  } catch (error) {
    if (
      error instanceof UserStepUpRequiredError ||
      error instanceof UserStepUpFailedError ||
      error instanceof UserStepUpRateLimitedError ||
      error instanceof UserStepUpUnavailableError
    ) {
      return userStepUpErrorResponse(error);
    }
    throw error;
  }

  const issuer = process.env.TOTP_ISSUER ?? "Zakrom";
  const secret = generateTotpSecret();
  const otpauthUrl = getTotpUri(email, issuer, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

  // Store the pending secret server-side (encrypted).
  // twoFactorTotpEnabled remains false until verify completes.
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
    data: { totpSecretEnc: encryptedSecret, twoFactorTotpEnabled: false },
  });

  // Only send QR code — do not expose plaintext secret or otpauth URI in response.
  const response = NextResponse.json({ ok: true, qrDataUrl });
  if (!stepUpResult.reusedSession) {
    applyUserStepUpSession(response, request, stepUpResult.sessionId);
  }
  return response;
}
