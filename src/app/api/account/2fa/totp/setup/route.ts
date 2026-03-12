import { NextResponse } from "next/server";
import QRCode from "qrcode";

import { auth } from "@/auth";
import { jsonRateLimited, jsonUnauthorized } from "@/lib/api/responses";
import { rateLimit } from "@/lib/auth/rate-limit";
import { generateTotpSecret, getTotpUri } from "@/lib/auth/totp";

export async function POST() {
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

  const issuer = process.env.TOTP_ISSUER ?? "Zakrom";
  const secret = generateTotpSecret();
  const otpauthUrl = getTotpUri(email, issuer, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

  return NextResponse.json({ ok: true, secret, otpauthUrl, qrDataUrl });
}
