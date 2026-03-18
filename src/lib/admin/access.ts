import type { UserRole } from "@prisma/client";

export const APP_USER_ROLES = ["USER", "SUPER_ADMIN"] as const;

export type ManagedUserRole = (typeof APP_USER_ROLES)[number];

const SUPER_ADMIN_CAPABILITIES = [
  "access_super_admin_panel",
  "export_audit_log",
  "manage_background_queues",
  "manage_cache",
  "manage_database_backups",
  "manage_feature_flags",
  "manage_refunds",
  "manage_user_api_keys",
  "manage_user_credits",
  "manage_user_impersonation",
  "manage_user_roles",
  "manage_user_status",
  "manage_user_tiers",
  "manage_users",
  "replay_billing_webhooks",
  "delete_users",
] as const;

export type AdminCapability = (typeof SUPER_ADMIN_CAPABILITIES)[number];

type AdminRolePolicy = {
  label: string;
  capabilities: readonly AdminCapability[];
};

const ADMIN_ROLE_POLICIES: Record<ManagedUserRole, AdminRolePolicy> = {
  USER: {
    label: "Kullanici",
    capabilities: [],
  },
  SUPER_ADMIN: {
    label: "Super Admin",
    capabilities: SUPER_ADMIN_CAPABILITIES,
  },
};

export const USER_ROLE_LABELS: Record<ManagedUserRole, string> = {
  USER: ADMIN_ROLE_POLICIES.USER.label,
  SUPER_ADMIN: ADMIN_ROLE_POLICIES.SUPER_ADMIN.label,
};

export const SUPER_ADMIN_PANEL_PATH = "/admin";

export type AdminCapabilityMap = Record<AdminCapability, boolean>;

export type AdminAccessProfile = {
  role: ManagedUserRole;
  capabilities: AdminCapabilityMap;
};

export function isManagedUserRole(value: unknown): value is ManagedUserRole {
  return typeof value === "string" && APP_USER_ROLES.includes(value as ManagedUserRole);
}

export function formatUserRoleLabel(role: unknown): string {
  if (!isManagedUserRole(role)) {
    return String(role ?? "Bilinmeyen");
  }

  return ADMIN_ROLE_POLICIES[role].label;
}

export function getAdminCapabilities(role: unknown): readonly AdminCapability[] {
  if (!isManagedUserRole(role)) {
    return [];
  }

  return ADMIN_ROLE_POLICIES[role].capabilities;
}

export function hasAdminCapability(role: unknown, capability: AdminCapability): boolean {
  return getAdminCapabilities(role).includes(capability);
}

export function canAccessSuperAdminPanel(role: unknown): boolean {
  return hasAdminCapability(role, "access_super_admin_panel");
}

export function isPrivilegedManagedRole(role: unknown) {
  return canAccessSuperAdminPanel(role);
}

export function buildAdminAccessProfile(role: ManagedUserRole): AdminAccessProfile {
  const capabilities = getAdminCapabilities(role);

  return {
    role,
    capabilities: Object.fromEntries(
      SUPER_ADMIN_CAPABILITIES.map((capability) => [capability, capabilities.includes(capability)])
    ) as AdminCapabilityMap,
  };
}

export function getPostLoginRedirectPath(role: UserRole | null | undefined): string {
  return canAccessSuperAdminPanel(role) ? SUPER_ADMIN_PANEL_PATH : "/dashboard";
}
