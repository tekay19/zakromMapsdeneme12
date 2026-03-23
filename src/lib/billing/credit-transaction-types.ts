const CREDIT_TRANSACTION_TYPE_LABELS: Record<string, string> = {
  SEARCH: "Standart Arama",
  DEEP_SEARCH: "Derin Arama",
  PAGE_LOAD: "Sayfa Yukleme",
  DEEP_PAGE_LOAD: "Derin Sayfa Yukleme",
  CACHE_HIT: "Onbellek Arama",
  API_CACHE_HIT: "Public API Onbellek",
  EXPORT: "Disa Aktarma",
  VISUAL_EXPORT: "Gorsel Export",
  EMAIL_UNLOCK: "Mail Kilidi Acma",
  EMAIL_UNLOCK_REFUND: "Mail Kilidi Iadesi",
  PURCHASE: "Kredi Satin Alma",
  SUBSCRIPTION_RENEWAL: "Abonelik Yenileme",
  BONUS: "Bonus Kredi",
  ADMIN_DEDUCTION: "Admin Dusumu",
  ADMIN_ADJUSTMENT: "Admin Ayari",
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
  "BONUS",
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
    return "Bilinmeyen Islem";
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
