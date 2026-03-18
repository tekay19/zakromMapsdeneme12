export type StoredUnlockJobSession = {
  version: 1;
  jobId: string;
  placeIds: string[];
  startedAtMs: number;
  savedAtMs: number;
  source: "dashboard" | "leads";
  progress?: StoredUnlockProgress;
};

type SaveUnlockJobSessionInput = Omit<StoredUnlockJobSession, "version" | "savedAtMs"> & {
  version?: 1;
  savedAtMs?: number;
};

export type StoredUnlockProgress = {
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

export type InitialUnlockJobState = {
  jobId: string;
  placeIds: string[];
  startedAtMs: number;
  progress: StoredUnlockProgress | null;
  source: StoredUnlockJobSession["source"];
};

export const UNLOCK_JOB_SESSION_KEY = "unlock_job_session_v1";
export const UNLOCK_JOB_SESSION_TTL_MS = 30 * 60 * 1000;

function isBrowser() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function toPositiveInt(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.floor(parsed);
}

function toNonNegativeNumber(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

function normalizeProgress(value: unknown): StoredUnlockProgress | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Partial<StoredUnlockProgress>;
  return {
    totalTargets: toPositiveInt(raw.totalTargets),
    processed: toPositiveInt(raw.processed),
    completed: toPositiveInt(raw.completed),
    failed: toPositiveInt(raw.failed),
    skipped: toPositiveInt(raw.skipped),
    withEmail: toPositiveInt(raw.withEmail),
    unlocked: toPositiveInt(raw.unlocked),
    cost: toNonNegativeNumber(raw.cost),
    startedAtMs: toPositiveInt(raw.startedAtMs) || undefined,
    updatedAtMs: toPositiveInt(raw.updatedAtMs) || undefined,
  };
}

function normalizeSession(raw: unknown): StoredUnlockJobSession | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<StoredUnlockJobSession>;
  const jobId = typeof value.jobId === "string" ? value.jobId.trim() : "";
  const source = value.source === "dashboard" || value.source === "leads" ? value.source : null;
  const placeIds = Array.isArray(value.placeIds) ? value.placeIds.filter((id) => typeof id === "string" && id.trim().length > 0) : [];
  const startedAtMs = toPositiveInt(value.startedAtMs);
  const savedAtMs = toPositiveInt(value.savedAtMs);
  const progress = normalizeProgress(value.progress);
  if (!jobId || !source || placeIds.length === 0 || startedAtMs <= 0 || savedAtMs <= 0) return null;
  return {
    version: 1,
    jobId,
    placeIds,
    startedAtMs,
    savedAtMs,
    source,
    ...(progress ? { progress } : {}),
  };
}

export function saveUnlockJobSession(payload: SaveUnlockJobSessionInput): void {
  if (!isBrowser()) return;
  const normalized = normalizeSession({
    version: 1,
    jobId: payload.jobId,
    placeIds: payload.placeIds,
    startedAtMs: payload.startedAtMs,
    savedAtMs: payload.savedAtMs || Date.now(),
    source: payload.source,
    progress: payload.progress,
  });
  if (!normalized) return;
  window.localStorage.setItem(UNLOCK_JOB_SESSION_KEY, JSON.stringify(normalized));
}

export function readUnlockJobSession(nowMs: number = Date.now()): StoredUnlockJobSession | null {
  if (!isBrowser()) return null;
  const raw = window.localStorage.getItem(UNLOCK_JOB_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const normalized = normalizeSession(parsed);
    if (!normalized) {
      window.localStorage.removeItem(UNLOCK_JOB_SESSION_KEY);
      return null;
    }
    if (nowMs - normalized.savedAtMs > UNLOCK_JOB_SESSION_TTL_MS) {
      window.localStorage.removeItem(UNLOCK_JOB_SESSION_KEY);
      return null;
    }
    return normalized;
  } catch {
    window.localStorage.removeItem(UNLOCK_JOB_SESSION_KEY);
    return null;
  }
}

export function resolveInitialUnlockJobState(nowMs: number = Date.now()): InitialUnlockJobState | null {
  const restored = readUnlockJobSession(nowMs);
  if (!restored) return null;

  return {
    jobId: restored.jobId,
    placeIds: restored.placeIds,
    startedAtMs: restored.progress?.startedAtMs || restored.startedAtMs,
    progress: restored.progress || null,
    source: restored.source,
  };
}

export function clearUnlockJobSession(jobId?: string): void {
  if (!isBrowser()) return;
  if (!jobId) {
    window.localStorage.removeItem(UNLOCK_JOB_SESSION_KEY);
    return;
  }
  const existing = readUnlockJobSession();
  if (existing?.jobId === jobId) {
    window.localStorage.removeItem(UNLOCK_JOB_SESSION_KEY);
  }
}
