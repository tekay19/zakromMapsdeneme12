import "server-only";

import { redis } from "@/lib/redis";

export const ADMIN_FEATURE_FLAGS = [
  {
    key: "ff:SCRAPER_ENABLED",
    label: "Scraper Servisi",
    description: "Web scraping servisini ac/kapat",
    defaultValue: true,
  },
  {
    key: "ff:WIDE_DISCOVERY_ENABLED",
    label: "Wide Discovery",
    description: "Batch ilce taramalarini ac/kapat",
    defaultValue: true,
  },
  {
    key: "ff:PUBLIC_API_ENABLED",
    label: "Public API (v1)",
    description: "Harici API erisimini ac/kapat",
    defaultValue: true,
  },
  {
    key: "ff:SIGNUP_ENABLED",
    label: "Yeni Kayitlar",
    description: "Yeni kullanici kayitlarini ac/kapat",
    defaultValue: true,
  },
  {
    key: "ff:STRIPE_PAYMENTS_ENABLED",
    label: "Stripe Odemeler",
    description: "Odeme almayi ac/kapat",
    defaultValue: true,
  },
  {
    key: "ff:DEEP_SEARCH_ENABLED",
    label: "Deep Search",
    description: "Derin arama ozelligini ac/kapat",
    defaultValue: true,
  },
  {
    key: "ff:EXPORT_ENABLED",
    label: "Export",
    description: "Disa aktarma ozelligini ac/kapat",
    defaultValue: true,
  },
] as const;

export type AdminFeatureFlagDefinition = (typeof ADMIN_FEATURE_FLAGS)[number];
export type AdminFeatureFlagKey = AdminFeatureFlagDefinition["key"];
export type AdminFeatureFlagState = AdminFeatureFlagDefinition & {
  enabled: boolean;
};

const ADMIN_FEATURE_FLAG_MAP: ReadonlyMap<string, AdminFeatureFlagDefinition> = new Map(
  ADMIN_FEATURE_FLAGS.map((flag) => [flag.key, flag] as const)
);

function parseRedisBoolean(rawValue: string | null, fallback: boolean) {
  if (rawValue === null) {
    return fallback;
  }

  const normalized = rawValue.trim().toLowerCase();
  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
    return true;
  }

  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") {
    return false;
  }

  return fallback;
}

export function isAdminFeatureFlagKey(value: unknown): value is AdminFeatureFlagKey {
  return typeof value === "string" && ADMIN_FEATURE_FLAG_MAP.has(value);
}

export function getAdminFeatureFlagDefinition(key: string) {
  return ADMIN_FEATURE_FLAG_MAP.get(key) ?? null;
}

export async function readAdminFeatureFlags(): Promise<AdminFeatureFlagState[]> {
  const values = await redis.mget(...ADMIN_FEATURE_FLAGS.map((flag) => flag.key)).catch(() =>
    ADMIN_FEATURE_FLAGS.map(() => null)
  );

  return ADMIN_FEATURE_FLAGS.map((flag, index) => ({
    ...flag,
    enabled: parseRedisBoolean(values[index] ?? null, flag.defaultValue),
  }));
}

export async function readAdminFeatureFlag(key: AdminFeatureFlagKey): Promise<AdminFeatureFlagState> {
  const definition = getAdminFeatureFlagDefinition(key);
  if (!definition) {
    throw new Error(`Unknown admin feature flag: ${key}`);
  }

  const value = await redis.get(key).catch(() => null);
  return {
    ...definition,
    enabled: parseRedisBoolean(value, definition.defaultValue),
  };
}

export async function writeAdminFeatureFlag(key: AdminFeatureFlagKey, enabled: boolean) {
  const previous = await readAdminFeatureFlag(key);
  await redis.set(key, enabled ? "true" : "false");

  return {
    previous,
    next: {
      ...previous,
      enabled,
    },
  };
}
