export const ADMIN_SUBSCRIPTION_TIERS = ["FREE", "STARTER", "PRO", "BUSINESS"] as const;

export type AdminSubscriptionTier = (typeof ADMIN_SUBSCRIPTION_TIERS)[number];

export const ADMIN_SUBSCRIPTION_TIER_LABELS: Record<AdminSubscriptionTier, string> = {
  FREE: "Free",
  STARTER: "Starter",
  PRO: "Growth",
  BUSINESS: "Business",
};

export const ADMIN_DEFAULT_CREDITS_BY_TIER: Record<AdminSubscriptionTier, number> = {
  FREE: 50,
  STARTER: 500,
  PRO: 2500,
  BUSINESS: 7500,
};

export const ADMIN_USER_ROLES = ["USER", "SUPER_ADMIN"] as const;

export type AdminUserRoleOption = (typeof ADMIN_USER_ROLES)[number];

export function isAdminSubscriptionTier(value: unknown): value is AdminSubscriptionTier {
  return typeof value === "string" && ADMIN_SUBSCRIPTION_TIERS.includes(value as AdminSubscriptionTier);
}

export function isAdminUserRoleOption(value: unknown): value is AdminUserRoleOption {
  return typeof value === "string" && ADMIN_USER_ROLES.includes(value as AdminUserRoleOption);
}
