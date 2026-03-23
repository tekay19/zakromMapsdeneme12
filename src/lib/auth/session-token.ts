import { cookies } from "next/headers";
import { decode, type JWT } from "next-auth/jwt";

import { prisma } from "@/lib/prisma";
import { serializeJwtValidFrom } from "@/lib/auth/session-lifecycle";
import {
  getTwoFactorStateSyncPatch,
  hasEnabledTwoFactor,
} from "@/lib/auth/two-factor";

export type SessionTokenPayload = JWT & {
  id?: string;
  role?: string;
  banned?: boolean;
  sessionNonce?: string;
  jwtValidFrom?: number;
  twoFactorEnabled?: boolean;
};

type SessionCookieDescriptor = {
  tokenValue: string;
  salt: string;
};

export const AUTH_SESSION_COOKIE_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
] as const;

export function resolveSessionCookieValue(cookieSource: {
  get: (name: string) => { value?: string } | undefined;
}): SessionCookieDescriptor | null {
  for (const cookieName of AUTH_SESSION_COOKIE_NAMES) {
    const cookieValue = cookieSource.get(cookieName)?.value;
    if (cookieValue) {
      return {
        tokenValue: cookieValue,
        salt: cookieName,
      };
    }
  }

  return null;
}

export async function decodeSessionTokenFromCookieStore(cookieSource: {
  get: (name: string) => { value?: string } | undefined;
}) {
  const sessionCookie = resolveSessionCookieValue(cookieSource);
  if (!sessionCookie) {
    return null;
  }

  return (await decode({
    token: sessionCookie.tokenValue,
    secret: process.env.AUTH_SECRET || "",
    salt: sessionCookie.salt,
  })) as SessionTokenPayload | null;
}

export async function decodeCurrentSessionToken() {
  const cookieStore = await cookies();
  return decodeSessionTokenFromCookieStore(cookieStore);
}

export async function requireValidatedSessionActor() {
  const token = await decodeCurrentSessionToken();
  if (!token?.id) {
    return null;
  }

  const actor = await prisma.user.findUnique({
    where: { id: token.id },
    select: {
      id: true,
      role: true,
      banned: true,
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: true,
      sessionNonce: true,
      jwtValidFrom: true,
    },
  });

  if (!actor || actor.banned) {
    return null;
  }

  const twoFactorPatch = getTwoFactorStateSyncPatch(actor);
  if (twoFactorPatch) {
    await prisma.user.update({
      where: { id: actor.id },
      data: twoFactorPatch,
    });
    Object.assign(actor, twoFactorPatch);
  }

  if (actor.role === "SUPER_ADMIN" && !hasEnabledTwoFactor(actor)) {
    return null;
  }

  if (token.sessionNonce !== actor.sessionNonce) {
    return null;
  }

  if (!token.iat) {
    return null;
  }

  const validFrom = serializeJwtValidFrom(actor.jwtValidFrom);
  if ((token.iat as number) < validFrom - 2) {
    return null;
  }

  return {
    token,
    actor,
  };
}
