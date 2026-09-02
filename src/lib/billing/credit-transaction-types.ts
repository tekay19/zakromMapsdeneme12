const CREDIT_TRANSACTION_TYPE_LABELS: Record<string, string> = {
  SEARCH: "Standard Search",
  DEEP_SEARCH: "Deep Search",
  PAGE_LOAD: "Page Load",
  DEEP_PAGE_LOAD: "Derin Page Load",
  CACHE_HIT: "Cache Search",
  API_CACHE_HIT: "Public API Cache",
  EXPORT: "Export",
  VISUAL_EXPORT: "Visual Export",
  EMAIL_UNLOCK: "Email Unlock",
  EMAIL_UNLOCK_REFUND: "Email Unlock Refund",
  PURCHASE: "Credit Purchase",
  SUBSCRIPTION_RENEWAL: "Subscription Renewal",
  REFUND_CLAWBACK: "Refund Clawback",
  BONUS: "Bonus Credit",
  ADMIN_DEDUCTION: "Admin Deduction",
  ADMIN_ADJUSTMENT: "Admin Adjustment",
};

export const ADMIN_CREDIT_TRANSACTION_FILTER_TYPES = [
  "SEARCH",
  "DEEP_SEARCH",
  "PAGE_LOAD",
  "DEEP_PAGE_LOAD",
  "CACHE_HIT",
  "API_CACHE_HIT",
  "EMAIL_UNLOCK",
  "EMAIL_UNLOCK_REFUND",
  "EXPORT",
  "VISUAL_EXPORT",
  "PURCHASE",
  "SUBSCRIPTION_RENEWAL",
  "REFUND_CLAWBACK",
  "BONUS",
  "ADMIN_ADJUSTMENT",
  "ADMIN_DEDUCTION",
] as const;

const LEGACY_ADMIN_CREDIT_TRANSACTION_FILTER_ALIASES = {
  TOPUP: "PURCHASE",
  API_CALL: "API_CACHE_HIT",
  ADMIN_ADJUSTMENT: "ADMIN_DEDUCTION",
} as const;

type AdminCreditTransactionFilterType = (typeof ADMIN_CREDIT_TRANSACTION_FILTER_TYPES)[number];

const ADMIN_CREDIT_TRANSACTION_QUERY_TYPES = new Set<string>([
  ...ADMIN_CREDIT_TRANSACTION_FILTER_TYPES,
  ...Object.keys(LEGACY_ADMIN_CREDIT_TRANSACTION_FILTER_ALIASES),
]);

export function formatCreditTransactionType(type: string | null | undefined) {
  const normalized = String(type || "").trim();
  if (!normalized) {
    return "Unknown Transaction";
  }

  return CREDIT_TRANSACTION_TYPE_LABELS[normalized] || normalized.replace(/_/g, " ");
}

export function isAdminCreditTransactionFilterType(value: unknown): value is AdminCreditTransactionFilterType {
  return (
    typeof value === "string" &&
    (ADMIN_CREDIT_TRANSACTION_FILTER_TYPES as readonly string[]).includes(value)
  );
}

export function resolveAdminCreditTransactionFilterValues(value: unknown): string[] {
  const raw = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!raw || !ADMIN_CREDIT_TRANSACTION_QUERY_TYPES.has(raw)) {
    return [];
  }

  const canonical = LEGACY_ADMIN_CREDIT_TRANSACTION_FILTER_ALIASES[
    raw as keyof typeof LEGACY_ADMIN_CREDIT_TRANSACTION_FILTER_ALIASES
  ] || raw;

  return Array.from(new Set([canonical, raw]));
}

