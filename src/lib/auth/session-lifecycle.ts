import { prisma } from "@/lib/prisma";

function createSessionNonce() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export type InvalidateUserSessionsOptions = {
  rotateSessionNonce?: boolean;
  jwtValidFrom?: Date;
};

export function serializeJwtValidFrom(value: Date) {
  return Math.floor(value.getTime() / 1000);
}

export async function issueNewSessionNonce(userId: string) {
  const sessionNonce = createSessionNonce();

  await prisma.user.update({
    where: { id: userId },
    data: { sessionNonce },
  });

  return sessionNonce;
}

export async function invalidateUserSessions(
  userId: string,
  options: InvalidateUserSessionsOptions = {}
) {
  const nextJwtValidFrom = options.jwtValidFrom ?? new Date();
  const nextSessionNonce = options.rotateSessionNonce ? createSessionNonce() : undefined;

  return prisma.user.update({
    where: { id: userId },
    data: {
      jwtValidFrom: nextJwtValidFrom,
      ...(nextSessionNonce ? { sessionNonce: nextSessionNonce } : {}),
    },
    select: {
      id: true,
      jwtValidFrom: true,
      sessionNonce: true,
    },
  });
}
