import "server-only";

import { type UserRole } from "@prisma/client";
import { z } from "zod";

import { isStrongPassword, isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import {
  ADMIN_DEFAULT_CREDITS_BY_TIER,
  ADMIN_SUBSCRIPTION_TIERS,
  isAdminSubscriptionTier,
} from "@/lib/admin/constants";
import { hasAdminCapability, isManagedUserRole, isPrivilegedManagedRole, type ManagedUserRole } from "@/lib/admin/access";

const adminCreateUserSchema = z.object({
  name: z.string().trim().max(120).optional().or(z.literal("")),
  email: z.string().trim().min(1, "E-posta zorunludur."),
  password: z.string().min(1, "Sifre zorunludur."),
  subscriptionTier: z.string().trim().optional(),
  role: z.string().trim().optional(),
  credits: z.number().int().min(0).max(1_000_000).optional(),
});

function getAllowedSuperAdminEmails() {
  return (process.env.SUPER_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

function canAssignSuperAdmin(email: string) {
  return getAllowedSuperAdminEmails().includes(email.trim().toLowerCase());
}

export type ParsedAdminCreateUser = {
  name: string | null;
  email: string;
  password: string;
  subscriptionTier: (typeof ADMIN_SUBSCRIPTION_TIERS)[number];
  role: ManagedUserRole;
  credits: number;
};

export function getDefaultCreditsForTier(tier: (typeof ADMIN_SUBSCRIPTION_TIERS)[number]) {
  return ADMIN_DEFAULT_CREDITS_BY_TIER[tier];
}

export function parseAdminCreateUserInput(
  rawBody: unknown,
  actorRole: UserRole
): { ok: true; data: ParsedAdminCreateUser } | { ok: false; message: string } {
  const parsed = adminCreateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message || "Gecersiz kullanici verisi.",
    };
  }

  const email = normalizeEmail(parsed.data.email);
  if (!isValidEmail(email)) {
    return { ok: false, message: "Gecersiz e-posta adresi." };
  }

  if (!isStrongPassword(parsed.data.password)) {
    return {
      ok: false,
      message: "Sifre en az 10 karakter olmali; buyuk harf, kucuk harf, rakam ve sembol icermelidir.",
    };
  }

  const subscriptionTier = isAdminSubscriptionTier(parsed.data.subscriptionTier)
    ? parsed.data.subscriptionTier
    : "FREE";

  const role = isManagedUserRole(parsed.data.role) ? parsed.data.role : "USER";
  if (isPrivilegedManagedRole(role)) {
    if (!hasAdminCapability(actorRole, "manage_user_roles")) {
      return { ok: false, message: "Bu rolu atamak icin yetkiniz yok." };
    }
    if (!canAssignSuperAdmin(email)) {
      return {
        ok: false,
        message: "Bu e-posta SUPER_ADMIN olamaz. SUPER_ADMIN_EMAILS listesine ekleyin.",
      };
    }
  }

  const credits =
    typeof parsed.data.credits === "number" ? parsed.data.credits : getDefaultCreditsForTier(subscriptionTier);

  return {
    ok: true,
    data: {
      name: parsed.data.name?.trim() || null,
      email,
      password: parsed.data.password,
      subscriptionTier,
      role,
      credits,
    },
  };
}
