import { randomBytes } from "crypto";

import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/auth/tokens";

const RECOVERY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const DEFAULT_RECOVERY_CODE_COUNT = 8;

function createRecoveryCodeChunk(length: number) {
  let output = "";

  while (output.length < length) {
    const randomValue = randomBytes(1)[0] % RECOVERY_CODE_ALPHABET.length;
    output += RECOVERY_CODE_ALPHABET[randomValue];
  }

  return output;
}

export function normalizeRecoveryCode(value: string) {
  return value.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

function formatRecoveryCode(value: string) {
  const normalized = normalizeRecoveryCode(value);
  if (normalized.length <= 4) {
    return normalized;
  }

  return `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}`;
}

function buildRecoveryCodeValue() {
  return formatRecoveryCode(`${createRecoveryCodeChunk(4)}${createRecoveryCodeChunk(4)}`);
}

export async function replaceRecoveryCodes(userId: string, count = DEFAULT_RECOVERY_CODE_COUNT) {
  const total = Math.max(4, Math.min(16, Math.floor(count || DEFAULT_RECOVERY_CODE_COUNT)));
  const rawCodes = Array.from({ length: total }, () => buildRecoveryCodeValue());

  await prisma.$transaction(async (tx) => {
    await tx.twoFactorRecoveryCode.deleteMany({
      where: { userId },
    });

    await tx.twoFactorRecoveryCode.createMany({
      data: rawCodes.map((code) => ({
        userId,
        codeHash: hashToken(normalizeRecoveryCode(code)),
      })),
    });
  });

  return rawCodes;
}

export async function verifyRecoveryCode(userId: string, code: string) {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) {
    return false;
  }

  const codeHash = hashToken(normalized);
  const record = await prisma.twoFactorRecoveryCode.findFirst({
    where: {
      userId,
      codeHash,
      usedAt: null,
    },
  });

  if (!record) {
    return false;
  }

  await prisma.twoFactorRecoveryCode.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });

  return true;
}

export async function countRemainingRecoveryCodes(userId: string) {
  return prisma.twoFactorRecoveryCode.count({
    where: {
      userId,
      usedAt: null,
    },
  });
}
