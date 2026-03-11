import type { PrismaClient } from "@prisma/client";

export type DatabaseRuntimeRole = "web" | "worker" | "public_api";

const ROLE_TO_URL_ENV: Record<DatabaseRuntimeRole, string> = {
  web: "DATABASE_URL_WEB",
  worker: "DATABASE_URL_WORKER",
  public_api: "DATABASE_URL_PUBLIC_API",
};

const ROLE_ENV_CANDIDATES = [
  "DATABASE_RUNTIME_ROLE",
  "APP_RUNTIME_ROLE",
  "PROCESS_RUNTIME_ROLE",
] as const;

export function resolveDatabaseRuntimeRole(fallback: DatabaseRuntimeRole = "web"): DatabaseRuntimeRole {
  for (const key of ROLE_ENV_CANDIDATES) {
    const value = (process.env[key] || "").trim().toLowerCase();
    if (value === "web" || value === "worker" || value === "public_api") {
      return value;
    }
  }
  return fallback;
}

export function resolveDatabaseUrlForRole(role: DatabaseRuntimeRole): string | undefined {
  const roleUrl = (process.env[ROLE_TO_URL_ENV[role]] || "").trim();
  if (roleUrl) return roleUrl;
  const defaultUrl = (process.env.DATABASE_URL || "").trim();
  return defaultUrl || undefined;
}

export function isDatabaseRoleSeparationEnforced() {
  return process.env.DATABASE_ROLE_SEPARATION_ENFORCED === "true";
}

export function validateDatabaseRoleConfig(role: DatabaseRuntimeRole) {
  if (!isDatabaseRoleSeparationEnforced()) {
    return;
  }
  const roleUrl = (process.env[ROLE_TO_URL_ENV[role]] || "").trim();
  if (!roleUrl) {
    throw new Error(
      `[DB] DATABASE_ROLE_SEPARATION_ENFORCED=true but ${ROLE_TO_URL_ENV[role]} is missing for role "${role}".`
    );
  }
}

export function resolvePrismaDatasourceOverride(role: DatabaseRuntimeRole) {
  const url = resolveDatabaseUrlForRole(role);
  if (!url) return undefined;
  return { db: { url } } as { db: { url: string } };
}

export function getPrismaGlobalCache() {
  return globalThis as unknown as {
    __prismaByRole?: Partial<Record<DatabaseRuntimeRole, PrismaClient>>;
  };
}
