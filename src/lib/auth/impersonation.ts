import type { UserRole } from "@prisma/client";
import { decode, encode } from "next-auth/jwt";

export const IMPERSONATION_COOKIE_NAME = "__Secure-zakrom.impersonation";
export const IMPERSONATION_MAX_AGE_SECONDS = 15 * 60;
export const IMPERSONATION_COOKIE_ALIASES = [
  IMPERSONATION_COOKIE_NAME,
  "zakrom.impersonation",
];

export type ImpersonationTokenPayload = {
  sub: string;
  adminUserId: string;
  adminRole: UserRole;
  sessionNonce: string;
  jwtValidFrom: number;
  impersonationId: string;
  exp: number;
  iat: number;
};

type CreateImpersonationTokenInput = {
  adminUserId: string;
  adminRole: UserRole;
  sessionNonce: string;
  jwtValidFrom: number;
  targetUserId: string;
  expiresInSeconds?: number;
};

export type ActiveImpersonationSession = {
  userId: string;
  role: string;
  sessionNonce: string;
  jwtValidFrom: number;
};

export async function createImpersonationToken(input: CreateImpersonationTokenInput) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresInSeconds = input.expiresInSeconds ?? IMPERSONATION_MAX_AGE_SECONDS;
  const payload: ImpersonationTokenPayload = {
    sub: input.targetUserId,
    adminUserId: input.adminUserId,
    adminRole: input.adminRole,
    sessionNonce: input.sessionNonce,
    jwtValidFrom: input.jwtValidFrom,
    impersonationId: `imp_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    iat: issuedAt,
    exp: issuedAt + expiresInSeconds,
  };

  return encode({
    token: payload,
    secret: process.env.AUTH_SECRET || "",
    salt: IMPERSONATION_COOKIE_NAME,
  });
}

export function isExpiredImpersonationPayload(payload: { exp?: number | null }) {
  return typeof payload.exp === "number" && payload.exp < Math.floor(Date.now() / 1000);
}

export function isImpersonationSessionValid(
  payload: ImpersonationTokenPayload,
  activeSession: ActiveImpersonationSession | null
) {
  if (!activeSession) {
    return false;
  }

  return (
    payload.adminUserId === activeSession.userId &&
    payload.adminRole === "SUPER_ADMIN" &&
    activeSession.role === "SUPER_ADMIN" &&
    payload.sessionNonce === activeSession.sessionNonce &&
    payload.jwtValidFrom === activeSession.jwtValidFrom
  );
}

export async function verifyImpersonationToken(tokenStr: string) {
  try {
    const decoded = await decode({
      token: tokenStr,
      secret: process.env.AUTH_SECRET || "",
      salt: IMPERSONATION_COOKIE_NAME,
    });

    if (
      decoded &&
      typeof decoded.sub === "string" &&
      typeof decoded.adminUserId === "string" &&
      typeof decoded.adminRole === "string" &&
      typeof decoded.sessionNonce === "string" &&
      typeof decoded.jwtValidFrom === "number" &&
      typeof decoded.impersonationId === "string" &&
      typeof decoded.iat === "number" &&
      typeof decoded.exp === "number"
    ) {
      const payload = decoded as unknown as ImpersonationTokenPayload;
      if (isExpiredImpersonationPayload(payload)) {
        return null;
      }
      return payload;
    }

    return null;
  } catch {
    return null;
  }
}
