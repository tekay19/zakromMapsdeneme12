export type UnlockProgressShape = {
  totalTargets: number;
  processed: number;
  completed: number;
  failed: number;
  skipped: number;
  withEmail: number;
  unlocked: number;
  cost: number;
  startedAtMs?: number;
  updatedAtMs?: number;
};

export type UnlockPhase = "queued" | "running" | "stalled" | "completed" | "failed";

const ETA_FALLBACK_PER_TARGET_SEC = 20;
const ETA_MIN_SEC = 15;
const ETA_MAX_SEC = 30 * 60;
const STALLED_THRESHOLD_MS = 45_000;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toPositiveInt(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.floor(parsed);
}

function normalizeProgress(progress: UnlockProgressShape) {
  return {
    totalTargets: toPositiveInt(progress.totalTargets),
    processed: toPositiveInt(progress.processed),
    completed: toPositiveInt(progress.completed),
    failed: toPositiveInt(progress.failed),
    skipped: toPositiveInt(progress.skipped),
    withEmail: toPositiveInt(progress.withEmail),
    startedAtMs: toPositiveInt(progress.startedAtMs),
    updatedAtMs: toPositiveInt(progress.updatedAtMs),
  };
}

export function estimateUnlockEtaSec(
  progress: UnlockProgressShape | null | undefined,
  startedAtMs?: number | null,
  nowMs: number = Date.now()
): number | null {
  if (!progress) return null;
  const normalized = normalizeProgress(progress);
  const totalTargets = normalized.totalTargets;
  const processed = normalized.processed;
  if (totalTargets <= 0) return null;
  const remaining = Math.max(0, totalTargets - processed);
  if (remaining === 0) return 0;

  const effectiveStartedAtMs = toPositiveInt(startedAtMs) || normalized.startedAtMs;
  const elapsedSec = effectiveStartedAtMs > 0 ? Math.max(1, Math.floor((nowMs - effectiveStartedAtMs) / 1000)) : 0;

  let etaSec = remaining * ETA_FALLBACK_PER_TARGET_SEC;
  if (processed >= 3 && elapsedSec > 0) {
    etaSec = Math.ceil((elapsedSec / processed) * remaining);
  }

  return clamp(etaSec, ETA_MIN_SEC, ETA_MAX_SEC);
}

export function resolveUnlockPhase(
  progress: UnlockProgressShape | null | undefined,
  nowMs: number = Date.now()
): UnlockPhase {
  if (!progress) return "queued";
  const normalized = normalizeProgress(progress);
  const { totalTargets, processed, completed, failed, skipped, updatedAtMs } = normalized;

  if (totalTargets > 0 && processed >= totalTargets) {
    const onlyFailures = failed > 0 && completed === 0 && skipped === 0;
    return onlyFailures ? "failed" : "completed";
  }

  if (processed === 0) return "queued";

  if (updatedAtMs > 0 && nowMs - updatedAtMs >= STALLED_THRESHOLD_MS) {
    return "stalled";
  }

  return "running";
}

function formatEta(etaSec: number | null | undefined): string {
  if (etaSec === null || etaSec === undefined) return "ETA: hesaplanıyor";
  if (etaSec <= 0) return "ETA: tamamlandı";
  const minutes = Math.floor(etaSec / 60);
  const seconds = etaSec % 60;
  if (minutes <= 0) return `ETA: ~${seconds} sn`;
  return `ETA: ~${minutes} dk ${seconds.toString().padStart(2, "0")} sn`;
}

export function formatUnlockStatusText(
  progress: UnlockProgressShape | null | undefined,
  phase: UnlockPhase,
  etaSec: number | null
): string {
  if (!progress) return "E-posta kazıma kuyruğa alındı, sonuçlar hazırlanıyor.";
  const normalized = normalizeProgress(progress);
  const core = `${normalized.processed}/${normalized.totalTargets} işlendi • ${normalized.withEmail} e-posta bulunan kayıt`;
  if (phase === "queued") return `Kuyruğa alındı • ${core}`;
  if (phase === "stalled") return `Derin tarama sürüyor • ${core} • ${formatEta(etaSec)}`;
  if (phase === "running") return `${core} • ${formatEta(etaSec)}`;
  if (phase === "failed") return `İşlem tamamlanamadı • ${core}`;
  return `Tamamlandı • ${core}`;
}

export function resolveUnlockPercent(progress: UnlockProgressShape | null | undefined): number {
  if (!progress) return 0;
  const normalized = normalizeProgress(progress);
  if (normalized.totalTargets <= 0) return 0;
  return clamp(Math.round((normalized.processed / normalized.totalTargets) * 100), 0, 100);
}

export function secondsSinceLastProgress(
  progress: UnlockProgressShape | null | undefined,
  nowMs: number = Date.now()
): number | null {
  if (!progress) return null;
  const updatedAtMs = toPositiveInt(progress.updatedAtMs);
  if (updatedAtMs <= 0) return null;
  return Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
}
