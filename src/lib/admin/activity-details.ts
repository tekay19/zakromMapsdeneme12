export type AdminDetailTone = "default" | "positive" | "negative";

export type AdminDetailItem = {
  label: string;
  value: string;
  tone?: AdminDetailTone;
};

type CreditTransactionLike = {
  amount?: number | null;
  type?: string | null;
  description?: string | null;
  metadata?: unknown;
};

type AuditEntryLike = {
  action?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  result?: string | null;
  ip?: string | null;
  route?: string | null;
  requestId?: string | null;
  metadata?: unknown;
  diff?: unknown;
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as JsonRecord;
}

function hasDisplayValue(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function readString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readBoolean(value: unknown) {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function appendItem(items: AdminDetailItem[], label: string, value: string | null, tone: AdminDetailTone = "default") {
  if (!value) return;
  const key = `${label}::${value}`;
  if (items.some((item) => `${item.label}::${item.value}` === key)) return;
  items.push({ label, value, tone });
}

function formatNumber(value: number | null) {
  if (value === null || !Number.isFinite(value)) return null;
  return value.toLocaleString("tr-TR");
}

function formatCredits(value: number | null) {
  const formatted = formatNumber(value);
  return formatted ? `${formatted} kredi` : null;
}

function formatDelta(value: number | null) {
  if (value === null || !Number.isFinite(value)) return null;
  const formatted = formatNumber(value);
  if (!formatted) return null;
  return `${value >= 0 ? "+" : ""}${formatted}`;
}

function formatDateTime(value: unknown) {
  const raw = readString(value);
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString("tr-TR");
}

function formatRange(start: unknown, end: unknown) {
  const startLabel = formatDateTime(start);
  const endLabel = formatDateTime(end);

  if (startLabel && endLabel) return `${startLabel} -> ${endLabel}`;
  if (startLabel) return `Baslangic: ${startLabel}`;
  if (endLabel) return `Bitis: ${endLabel}`;
  return null;
}

function formatInterval(interval: unknown, intervalCount: unknown) {
  const rawInterval = readString(interval)?.toLowerCase();
  const count = readNumber(intervalCount) ?? 1;

  if (!rawInterval) return null;

  if (rawInterval === "month") {
    return count > 1 ? `${count} ayda bir` : "Aylik";
  }
  if (rawInterval === "year") {
    return count > 1 ? `${count} yilda bir` : "Yillik";
  }
  if (rawInterval === "week") {
    return count > 1 ? `${count} haftada bir` : "Haftalik";
  }
  if (rawInterval === "day") {
    return count > 1 ? `${count} gunde bir` : "Gunluk";
  }

  return count > 1 ? `${rawInterval} x${count}` : rawInterval;
}

function formatCreditFlow(previousCredits: unknown, nextCredits: unknown, deltaOverride?: unknown) {
  const previous = readNumber(previousCredits);
  const next = readNumber(nextCredits);
  const delta = readNumber(deltaOverride);

  if (previous !== null && next !== null) {
    const resolvedDelta = delta ?? next - previous;
    const deltaLabel = formatDelta(resolvedDelta);
    return deltaLabel
      ? `${formatNumber(previous)} -> ${formatNumber(next)} (${deltaLabel})`
      : `${formatNumber(previous)} -> ${formatNumber(next)}`;
  }

  if (delta !== null) {
    return formatDelta(delta);
  }

  return null;
}

function formatEmailPolicy(policy: unknown) {
  const normalized = readString(policy);
  if (!normalized) return null;

  if (normalized === "existing_unlocked_only") {
    return "Yalnizca acik ve zaten mevcut mailler";
  }

  return normalized.replace(/_/g, " ");
}

function formatAlignmentMode(mode: unknown) {
  const normalized = readString(mode);
  if (!normalized) return null;

  if (normalized === "PLAN_FLOOR") return "Plan tabanina yukseltti";
  if (normalized === "PRESERVE_BALANCE") return "Mevcut bakiye korundu";
  return normalized.replace(/_/g, " ");
}

function formatSource(source: unknown) {
  const normalized = readString(source);
  if (!normalized) return null;

  const labels: Record<string, string> = {
    checkout_session_completed: "Stripe checkout",
    invoice_payment_succeeded: "Stripe invoice",
    admin_tier_change: "Admin tier degisimi",
  };

  return labels[normalized] || normalized.replace(/_/g, " ");
}

function formatTarget(targetType: unknown, targetId: unknown) {
  const typeLabel = readString(targetType);
  const idLabel = readString(targetId);
  if (typeLabel && idLabel) return `${typeLabel}:${idLabel}`;
  return typeLabel || idLabel || null;
}

function appendCommonMetadataItems(items: AdminDetailItem[], metadata: JsonRecord | null, amount?: number | null) {
  if (!metadata) return;

  appendItem(
    items,
    "Kredi etkisi",
    formatCreditFlow(metadata.previousCredits, metadata.nextCredits, metadata.grantedCredits ?? metadata.amount ?? amount),
    amount && amount < 0 ? "negative" : amount && amount > 0 ? "positive" : "default"
  );
  appendItem(items, "Paket", readString(metadata.previousValue) && readString(metadata.newValue)
    ? `${readString(metadata.previousValue)} -> ${readString(metadata.newValue)}`
    : readString(metadata.tier));
  appendItem(items, "Plan kredisi", formatCredits(readNumber(metadata.planCredits) ?? readNumber(metadata.refill)));
  appendItem(items, "Periyot", formatInterval(metadata.billingInterval, metadata.billingIntervalCount));
  appendItem(
    items,
    "Donem",
    formatRange(
      metadata.currentPeriodStart ?? metadata.stripeCurrentPeriodStart ?? metadata.periodStart,
      metadata.currentPeriodEnd ?? metadata.stripeCurrentPeriodEnd ?? metadata.periodEnd
    )
  );
  appendItem(items, "Format", readString(metadata.format)?.toUpperCase() || null);
  appendItem(items, "Kayit", formatNumber(readNumber(metadata.placeCount) ?? readNumber(metadata.count)));
  appendItem(items, "Maliyet", formatCredits(readNumber(metadata.cost) ?? readNumber(metadata.exportCost)));
  appendItem(items, "Mail modu", readBoolean(metadata.includeEmails) === null ? null : readBoolean(metadata.includeEmails) ? "Acik mailler dahil" : "Mail ekleme kapali");
  appendItem(items, "Mail kurali", formatEmailPolicy(metadata.emailPolicy));
  appendItem(items, "Ucretsiz unlock", formatNumber(readNumber(metadata.freeUnlockCount)));
  appendItem(items, "Ucretli unlock", formatNumber(readNumber(metadata.paidUnlockCount)));
  appendItem(items, "Enrichment isi", formatNumber(readNumber(metadata.enrichmentJobs)));
  appendItem(items, "Aylik limit", formatNumber(readNumber(metadata.limit)));
  appendItem(items, "Sebep", readString(metadata.reason));
  appendItem(items, "Yapan", readString(metadata.adminEmail));
  appendItem(items, "Hedef", readString(metadata.targetEmail));
  appendItem(items, "2FA", readBoolean(metadata.enabledEmailTwoFactor) ? "Email 2FA acildi" : null);
  appendItem(items, "Bakiye modu", formatAlignmentMode(metadata.creditAlignmentMode));
  appendItem(items, "Kaynak", formatSource(metadata.source));
  appendItem(items, "Paket ID", readString(metadata.packId));
  appendItem(items, "Is ID", readString(metadata.jobId));
  appendItem(items, "Session", readString(metadata.stripeCheckoutSessionId) ?? readString(metadata.stripeSessionId));
  appendItem(items, "Invoice", readString(metadata.stripeInvoiceId));
  appendItem(items, "Subscription", readString(metadata.stripeSubscriptionId));
  appendItem(items, "Customer", readString(metadata.stripeCustomerId));
  appendItem(items, "Request", readString(metadata.requestId));
  appendItem(items, "Hata", readString(metadata.error), "negative");
}

export function getCreditTransactionDetailItems(transaction: CreditTransactionLike) {
  const items: AdminDetailItem[] = [];
  const metadata = asRecord(transaction.metadata);
  const amount = readNumber(transaction.amount);

  if (amount !== null) {
    appendItem(
      items,
      "Tutar",
      formatCredits(amount),
      amount > 0 ? "positive" : amount < 0 ? "negative" : "default"
    );
  }

  appendCommonMetadataItems(items, metadata, amount);

  if (metadata) {
    const costPerPlace = readNumber(metadata.costPerPlace);
    appendItem(items, "Birim maliyet", formatCredits(costPerPlace));
  }

  return items;
}

export function getAuditLogDetailItems(entry: AuditEntryLike) {
  const items: AdminDetailItem[] = [];
  const metadata = asRecord(entry.metadata);
  const diff = asRecord(entry.diff);

  appendItem(items, "Sonuc", readString(entry.result));
  appendItem(items, "Target", formatTarget(entry.targetType, entry.targetId));
  appendItem(items, "Route", readString(entry.route));
  appendItem(items, "Request", readString(entry.requestId));
  appendItem(items, "IP", readString(entry.ip));
  appendCommonMetadataItems(items, metadata);

  if (diff) {
    appendItem(items, "Degisim", formatCreditFlow(diff.previousCredits, diff.newCredits, diff.delta));
    appendItem(
      items,
      "Alan",
      readString(diff.field) || (readString(diff.previousValue) && readString(diff.newValue)
        ? `${readString(diff.previousValue)} -> ${readString(diff.newValue)}`
        : null)
    );
  }

  return items;
}

export function hasAdminRawData(value: unknown) {
  if (!hasDisplayValue(value)) return false;
  if (typeof value === "object") {
    if (Array.isArray(value)) return value.length > 0;
    return Object.keys(value as Record<string, unknown>).length > 0;
  }
  return true;
}

export function stringifyAdminRawData(value: unknown) {
  if (!hasAdminRawData(value)) return null;

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
