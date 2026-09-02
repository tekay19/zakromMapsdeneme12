import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";

export const DEFAULT_API_KEY_SCOPE = "search:read";

function parsePositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

export function hashApiKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function buildApiKeyFingerprint(token: string) {
  const raw = String(token || "").trim();
  if (raw.length <= 6) return raw || "unknown";
  return raw.slice(-6);
}

export function buildApiKeyToken() {
  return `zakrom_${randomBytes(24).toString("hex")}`;
}

export function resolveDefaultApiKeyExpiry() {
  const days = parsePositiveInt(process.env.API_KEY_DEFAULT_EXPIRES_DAYS, 90);
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export function resolveDefaultApiKeyRateLimit() {
  return parsePositiveInt(process.env.API_KEY_DEFAULT_RPM, 1000);
}

export function normalizeApiKeyScopes(scopes?: string[] | null) {
  const normalized = (Array.isArray(scopes) ? scopes : [DEFAULT_API_KEY_SCOPE])
    .map((scope) => String(scope || "").trim().toLowerCase())
    .filter(Boolean);
  if (normalized.length === 0) return [DEFAULT_API_KEY_SCOPE];
  return Array.from(new Set(normalized));
}

export type ActiveApiKeyRecord = {
  id: string;
  userId: string;
  fingerprint: string;
  scopes: string[];
  rateLimitPerMin: number;
  expiresAt: Date;
  revokedAt: Date | null;
  user: {
    id: string;
    credits: number;
    subscriptionTier: string;
    banned: boolean;
  };
};

type ApiKeyReaderClient = Pick<typeof prisma, "apiKey">;

export async function findActiveApiKeyByToken(
  token: string,
  options?: { client?: ApiKeyReaderClient }
): Promise<ActiveApiKeyRecord | null> {
  const keyHash = hashApiKey(token);
  const now = new Date();
  const client = options?.client || prisma;

  const apiKey = await client.apiKey.findUnique({
    where: { keyHash },
    include: {
      user: {
        select: {
          id: true,
          credits: true,
          subscriptionTier: true,
          banned: true,
        },
      },
    },
  });

  if (!apiKey) return null;
  if (apiKey.revokedAt) return null;
  if (apiKey.expiresAt <= now) return null;
  return apiKey as ActiveApiKeyRecord;
}
