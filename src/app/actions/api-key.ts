"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import {
  buildApiKeyFingerprint,
  buildApiKeyToken,
  hashApiKey,
  normalizeApiKeyScopes,
  resolveDefaultApiKeyExpiry,
  resolveDefaultApiKeyRateLimit,
} from "@/lib/auth/api-key";

export async function generateApiKey() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Oturum açmanız gerekiyor.");
  const userId = session.user.id;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { subscriptionTier: true },
  });
  const tier = resolveSubscriptionTier(user?.subscriptionTier);
  const plan = PLANS[tier] || PLANS.FREE;
  if (!plan.features.apiAccess) {
    throw new Error("API erişimi sadece Business planında aktif.");
  }

  const token = buildApiKeyToken();
  const keyHash = hashApiKey(token);
  const fingerprint = buildApiKeyFingerprint(token);
  const scopes = normalizeApiKeyScopes(["search:read"]);
  const expiresAt = resolveDefaultApiKeyExpiry();
  const rateLimitPerMin = resolveDefaultApiKeyRateLimit();

  await prisma.$transaction(async (tx) => {
    // Revoke previously active keys to keep single-key UX in dashboard.
    await tx.apiKey.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await tx.apiKey.create({
      data: {
        userId,
        keyHash,
        fingerprint,
        scopes,
        rateLimitPerMin,
        expiresAt,
      },
    });

    // Legacy compatibility path.
    await tx.user.update({
      where: { id: userId },
      data: { apiKeyHash: keyHash },
    });
  });

  return {
    apiKey: token,
    fingerprint,
    scopes,
    rateLimitPerMin,
    expiresAt,
  };
}

export async function revokeApiKey() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Oturum açmanız gerekiyor.");
  const userId = session.user.id;

  await prisma.$transaction(async (tx) => {
    await tx.apiKey.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.user.update({
      where: { id: userId },
      data: { apiKeyHash: null },
    });
  });

  return { ok: true };
}

export async function getApiKeyStatus() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Oturum açmanız gerekiyor.");
  const userId = session.user.id;

  const activeKey = await prisma.apiKey.findFirst({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fingerprint: true,
      scopes: true,
      rateLimitPerMin: true,
      expiresAt: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });

  return {
    hasKey: Boolean(activeKey),
    activeKey: activeKey || null,
  };
}
