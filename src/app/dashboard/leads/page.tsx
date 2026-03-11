"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useDashboardData } from "@/components/dashboard/DashboardDataProvider";
import { EnrichmentWaitBadge } from "@/components/dashboard/EnrichmentWaitBadge";
import type { PlaceResult } from "@/lib/types";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Globe,
  Loader2,
  Mail,
  Phone,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  dashboardEnrichedRequest,
  dashboardSearchHistoryRequest,
  dashboardSearchHistoryResultsRequest,
  dashboardSearchRequest,
  dashboardStartExportRequest,
  dashboardUnlockRequest,
} from "@/app/dashboard/dashboard-api";
import {
  resolveAutoSelectedHistoryId,
  resolveHistoryResultsBodyState,
  resolveHistoryResultsCountLabel,
  resolveHistoryResultsEmptyMessage,
} from "@/app/dashboard/leads/history-view-state";
import {
  clearUnlockJobSession,
  readUnlockJobSession,
  saveUnlockJobSession,
} from "@/app/dashboard/unlock-job-session";
import { resolveUnlockedEmptyEmailState } from "@/app/dashboard/email-cell-state";
import {
  estimateUnlockEtaSec,
  formatUnlockStatusText,
  resolveUnlockPercent,
  resolveUnlockPhase,
  secondsSinceLastProgress,
} from "@/app/dashboard/unlock-progress-ui";
import { useEnrichmentSSE } from "@/app/dashboard/use-enrichment-sse";
import type { DashboardSearchHistoryItem } from "@/lib/dashboard/types";
import { resolveFailureLabel } from "@/lib/ui/failure-labels";
import { useNowTick } from "@/hooks/use-now-tick";

type ExportFormat = "csv" | "xlsx" | "json";
type SearchHistoryItem = DashboardSearchHistoryItem;
type UnlockJobProgress = {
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
type UnlockNotice = {
  kind: "info" | "success" | "error";
  text: string;
  jobId?: string | null;
  updatedAtMs: number;
};
const UNLOCK_POLL_BASE_TIMEOUT_MS = 5 * 60 * 1000;
const UNLOCK_POLL_MAX_TIMEOUT_MS = 30 * 60 * 1000;
const UNLOCK_POLL_PER_TARGET_MS = 20 * 1000;
const UNLOCK_POLL_INTERVAL_MS = Math.max(2500, Number(process.env.NEXT_PUBLIC_UNLOCK_POLL_INTERVAL_MS || 5000));
const UNLOCK_ENRICH_SYNC_EVERY_POLLS = Math.max(4, Number(process.env.NEXT_PUBLIC_UNLOCK_ENRICH_SYNC_EVERY_POLLS || 6));
const UNLOCK_PROGRESS_TICK_MS = Math.max(500, Number(process.env.NEXT_PUBLIC_UNLOCK_PROGRESS_TICK_MS || 1000));

function resolveUnlockPollTimeoutMs(totalTargets?: number): number {
  if (!Number.isFinite(totalTargets) || !totalTargets || totalTargets <= 0) {
    return UNLOCK_POLL_BASE_TIMEOUT_MS;
  }
  const fromTargets = totalTargets * UNLOCK_POLL_PER_TARGET_MS;
  return Math.max(UNLOCK_POLL_BASE_TIMEOUT_MS, Math.min(UNLOCK_POLL_MAX_TIMEOUT_MS, fromTargets));
}

function formatEtaLabel(etaSec: number | null): string {
  if (etaSec === null) return "ETA hesaplanıyor";
  if (etaSec <= 0) return "ETA tamamlandı";
  const minutes = Math.floor(etaSec / 60);
  const seconds = etaSec % 60;
  if (minutes <= 0) return `ETA ~${seconds} sn`;
  return `ETA ~${minutes} dk ${seconds.toString().padStart(2, "0")} sn`;
}

function resolveVisiblePhone(place: Pick<PlaceResult, "formatted_phone_number" | "phones">): string | null {
  const direct = (place.formatted_phone_number || "").trim();
  if (direct) return direct;
  if (Array.isArray(place.phones)) {
    const fallback = place.phones.find((value) => typeof value === "string" && value.trim().length > 0);
    if (fallback) return fallback.trim();
  }
  return null;
}

function resolveWebsiteDisplay(website?: string): string | null {
  const raw = (website || "").trim();
  if (!raw) return null;
  return raw.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

function comparablePlaceValue(place: Partial<PlaceResult> | undefined) {
  if (!place) return null;
  return JSON.stringify({
    emailUnlocked: place.emailUnlocked,
    emails: place.emails || [],
    maskedEmails: place.maskedEmails || [],
    emailCount: typeof place.emailCount === "number" ? place.emailCount : 0,
    scrapeStatus: place.scrapeStatus || "",
    website: place.website || "",
    phones: place.phones || [],
    socials: place.socials || {},
  });
}

function mergePlacesWithChangedIds(current: PlaceResult[], updates: Partial<PlaceResult>[]) {
  const byId = new Map<string, PlaceResult>();
  for (const p of current) byId.set(p.place_id, p);

  for (const update of updates) {
    const placeId = update.place_id;
    if (!placeId) continue;
    const previous = byId.get(placeId);
    byId.set(placeId, { ...(previous || ({ place_id: placeId, name: "" } as any)), ...(update as any) });
  }

  const merged: PlaceResult[] = [];
  const seen = new Set<string>();
  for (const p of current) {
    const next = byId.get(p.place_id);
    if (!next) continue;
    merged.push(next);
    seen.add(p.place_id);
  }
  for (const [placeId, value] of byId.entries()) {
    if (seen.has(placeId)) continue;
    merged.push(value);
  }

  const beforeById = new Map(current.map((p) => [p.place_id, p]));
  const afterById = new Map(merged.map((p) => [p.place_id, p]));
  const changedIds: string[] = [];
  const visited = new Set<string>();
  for (const update of updates) {
    const placeId = update.place_id;
    if (!placeId || visited.has(placeId)) continue;
    visited.add(placeId);
    const before = comparablePlaceValue(beforeById.get(placeId));
    const after = comparablePlaceValue(afterById.get(placeId));
    if (before !== after) changedIds.push(placeId);
  }

  return { merged, changedIds };
}

const AnalyticsMap = dynamic(
  () => import("@/components/AnalyticsMap").then((mod) => mod.AnalyticsMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[420px] rounded-2xl border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 dark:bg-black/30 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-foreground/60" />
      </div>
    ),
  }
);

export default function LeadsPage() {
  const { getLeads, invalidate } = useDashboardData();
  const initialUnlockSession = useMemo(
    () => {
      const restored = readUnlockJobSession();
      if (!restored) return null;
      return {
        jobId: restored.jobId,
        placeIds: restored.placeIds,
        startedAtMs: restored.progress?.startedAtMs || restored.startedAtMs,
        progress: (restored.progress as UnlockJobProgress | undefined) || null,
      };
    },
    []
  );
  const [leads, setLeads] = useState<PlaceResult[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyFilter, setHistoryFilter] = useState("");

  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [selectedQuery, setSelectedQuery] = useState<{ city: string; keyword: string } | null>(null);
  const [historyResults, setHistoryResults] = useState<PlaceResult[]>([]);

  const [historyResultsLoading, setHistoryResultsLoading] = useState(false);
  const [historyResultsError, setHistoryResultsError] = useState<string | null>(null);


  const [exportJobId, setExportJobId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [unlockJobId, setUnlockJobId] = useState<string | null>(initialUnlockSession?.jobId ?? null);
  const [unlockJobPlaceIds, setUnlockJobPlaceIds] = useState<string[]>(initialUnlockSession?.placeIds ?? []);
  const [unlockProgress, setUnlockProgress] = useState<UnlockJobProgress | null>(initialUnlockSession?.progress ?? null);
  const [unlockNotice, setUnlockNotice] = useState<UnlockNotice | null>(null);
  const [unlockStartedAt, setUnlockStartedAt] = useState<number | null>(initialUnlockSession?.startedAtMs ?? null);

  const unlockJobPlaceIdsRef = useRef<string[]>(initialUnlockSession?.placeIds ?? []);
  useEffect(() => {
    unlockJobPlaceIdsRef.current = unlockJobPlaceIds;
  }, [unlockJobPlaceIds]);

  const [highlightedPlaceIds, setHighlightedPlaceIds] = useState<string[]>([]);
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const restoreAppliedRef = useRef(false);
  const nowMs = useNowTick(Boolean(unlockJobId), UNLOCK_PROGRESS_TICK_MS);

  useEffect(() => {
    let cancelled = false;
    getLeads({ limit: 150 })
      .then((items) => {
        if (cancelled) return;
        setLeads(items || []);
      });
    return () => {
      cancelled = true;
    };
  }, [getLeads]);

  useEffect(() => {
    dashboardSearchHistoryRequest(30)
      .then((h) => setHistory(h as any))
      .finally(() => setHistoryLoading(false));
  }, []);

  const placeIds = useMemo(() => historyResults.map((l) => l.place_id).filter(Boolean), [historyResults]);
  const reducedWaitMotion = Boolean(unlockJobId) && historyResults.length > 30;
  const filteredHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return history;
    return (history || []).filter((h: any) => {
      const city = String(h?.city || "").toLowerCase();
      const keyword = String(h?.keyword || "").toLowerCase();
      return city.includes(q) || keyword.includes(q);
    });
  }, [history, historyFilter]);

  const historyResultsBodyState = useMemo(
    () =>
      resolveHistoryResultsBodyState({
        loading: historyResultsLoading,
        error: historyResultsError,
        selectedHistoryId,
        resultCount: historyResults.length,
      }),
    [historyResults.length, historyResultsError, historyResultsLoading, selectedHistoryId]
  );
  const historyResultsCountLabel = useMemo(
    () =>
      resolveHistoryResultsCountLabel({
        loading: historyResultsLoading,
        selectedHistoryId,
        resultCount: historyResults.length,
      }),
    [historyResults.length, historyResultsLoading, selectedHistoryId]
  );
  const historyResultsEmptyMessage = useMemo(
    () => resolveHistoryResultsEmptyMessage(historyResultsBodyState),
    [historyResultsBodyState]
  );

  const markPlaceIdsHighlighted = useCallback((placeIds: string[]) => {
    const uniqueIds = Array.from(new Set(placeIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;
    setHighlightedPlaceIds((prev) => Array.from(new Set([...prev, ...uniqueIds])));
    for (const placeId of uniqueIds) {
      const previousTimer = highlightTimersRef.current.get(placeId);
      if (previousTimer) clearTimeout(previousTimer);
      const timer = setTimeout(() => {
        setHighlightedPlaceIds((prev) => prev.filter((id) => id !== placeId));
        highlightTimersRef.current.delete(placeId);
      }, 3000);
      highlightTimersRef.current.set(placeId, timer);
    }
  }, []);

  const mergeUpdatesIntoLeads = useCallback((updates: Partial<PlaceResult>[]) => {
    if (!updates.length) return;
    setLeads((current) => {
      const next = mergePlacesWithChangedIds(current, updates);
      if (next.changedIds.length > 0) markPlaceIdsHighlighted(next.changedIds);
      return next.merged;
    });
  }, [markPlaceIdsHighlighted]);

  const mergeUpdatesIntoHistoryResults = useCallback((updates: Partial<PlaceResult>[]) => {
    if (!updates.length) return;
    setHistoryResults((current) => {
      const next = mergePlacesWithChangedIds(current, updates);
      if (next.changedIds.length > 0) markPlaceIdsHighlighted(next.changedIds);
      return next.merged;
    });
  }, [markPlaceIdsHighlighted]);

  const { connected: sseConnected } = useEnrichmentSSE(unlockJobId, {
    onPlaceUpdates: (updates) => {
      mergeUpdatesIntoLeads(updates as Partial<PlaceResult>[]);
      mergeUpdatesIntoHistoryResults(updates as Partial<PlaceResult>[]);
    },
    onProgressUpdate: (progress) => {
      setUnlockProgress(progress as UnlockJobProgress);
      if (!unlockStartedAt && progress.startedAtMs) {
        setUnlockStartedAt(progress.startedAtMs);
      }
    },
    onComplete: async (progress) => {
      setUnlockProgress(progress as UnlockJobProgress);
      const currentPlaceIds = unlockJobPlaceIdsRef.current;
      if (currentPlaceIds.length > 0) {
        const enriched = await dashboardEnrichedRequest(currentPlaceIds).catch(() => []);
        mergeUpdatesIntoLeads(enriched as any);
        mergeUpdatesIntoHistoryResults(enriched as any);
      }
      clearUnlockJobSession(unlockJobId!);
      setUnlockNotice({
        kind: "success",
        text: "E-posta kazıma tamamlandı.",
        jobId: unlockJobId,
        updatedAtMs: Date.now(),
      });
      setUnlockJobId(null);
      setUnlockJobPlaceIds([]);
      setUnlockProgress(null);
      setUnlockStartedAt(null);
      invalidate(["creditSummary", "analyticsSummary"]);
    },
    onRefund: () => {
      // Credits update will be reflected on terminal refresh.
    },
    onCancelled: (refundAmount, refundedPlaces) => {
      clearUnlockJobSession(unlockJobId!);
      setUnlockNotice({
        kind: "info",
        text: refundAmount > 0
          ? `İşlem iptal edildi. ${refundedPlaces} site için ${refundAmount} kredi iade edildi.`
          : "İşlem iptal edildi.",
        jobId: unlockJobId,
        updatedAtMs: Date.now(),
      });
      setUnlockJobId(null);
      setUnlockJobPlaceIds([]);
      setUnlockProgress(null);
      setUnlockStartedAt(null);
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
    },
  });

  const unlockPhase = useMemo(
    () => resolveUnlockPhase(unlockProgress, nowMs),
    [unlockProgress, nowMs]
  );
  const unlockEtaSec = useMemo(
    () => estimateUnlockEtaSec(unlockProgress, unlockStartedAt, nowMs),
    [unlockProgress, unlockStartedAt, nowMs]
  );
  const unlockProgressPercent = useMemo(
    () => resolveUnlockPercent(unlockProgress),
    [unlockProgress]
  );
  const unlockLastUpdateSec = useMemo(
    () => secondsSinceLastProgress(unlockProgress, nowMs),
    [unlockProgress, nowMs]
  );

  useEffect(() => {
    return () => {
      for (const timer of highlightTimersRef.current.values()) {
        clearTimeout(timer);
      }
      highlightTimersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (restoreAppliedRef.current) return;
    restoreAppliedRef.current = true;
    const restored = readUnlockJobSession();
    if (!restored) return;
    setUnlockJobId((current) => current ?? restored.jobId);
    setUnlockJobPlaceIds((current) => (current.length > 0 ? current : restored.placeIds));
    setUnlockStartedAt((current) => current ?? restored.progress?.startedAtMs ?? restored.startedAtMs);
    if (restored.progress) {
      setUnlockProgress((current) => current ?? (restored.progress as UnlockJobProgress));
    }
    setUnlockNotice({
      kind: "info",
      text: "Arka plan e-posta kazıma işlemi geri yüklendi.",
      jobId: restored.jobId,
      updatedAtMs: Date.now(),
    });
  }, []);

  useEffect(() => {
    if (unlockNotice?.kind !== "success") return;
    const timer = setTimeout(() => {
      setUnlockNotice((current) => (current?.kind === "success" ? null : current));
    }, 8000);
    return () => clearTimeout(timer);
  }, [unlockNotice]);

  useEffect(() => {
    if (!exportJobId) return;
    let stop = false;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/exports/${exportJobId}`);
        const data = await res.json();
        if (stop) return;
        setExportStatus(data.status);
        if (data.status === "completed" || data.status === "failed") {
          clearInterval(interval);
        }
      } catch {
        // ignore
      }
    }, 1200);
    return () => {
      stop = true;
      clearInterval(interval);
    };
  }, [exportJobId]);

  useEffect(() => {
    if (!unlockJobId) return;

    let stop = false;
    let pollCount = 0;
    let consecutivePollErrors = 0;
    const startedAt = unlockStartedAt || Date.now();
    let timeoutMs = UNLOCK_POLL_BASE_TIMEOUT_MS;
    saveUnlockJobSession({
      jobId: unlockJobId,
      placeIds: unlockJobPlaceIds,
      startedAtMs: startedAt,
      source: "leads",
    });

    const poll = async () => {
      while (!stop) {
        if (sseConnected) {
          await new Promise((r) => setTimeout(r, UNLOCK_POLL_INTERVAL_MS));
          continue;
        }
        if (typeof document !== "undefined" && document.hidden) {
          await new Promise((r) => setTimeout(r, UNLOCK_POLL_INTERVAL_MS));
          continue;
        }
        if (Date.now() - startedAt >= timeoutMs) {
          setUnlockNotice({
            kind: "info",
            text: "İşlem sürüyor, sonuçlar arka planda işleniyor. Biraz sonra sayfayı yenileyin.",
            jobId: unlockJobId,
            updatedAtMs: Date.now(),
          });
          clearUnlockJobSession(unlockJobId);
          setUnlockJobId(null);
          setUnlockJobPlaceIds([]);
          setUnlockProgress(null);
          setUnlockStartedAt(null);
          break;
        }

        try {
          const res = await fetch(`/api/jobs/${unlockJobId}`, { cache: "no-store" });
          if (!res.ok) {
            throw new Error(`Poll request failed with ${res.status}`);
          }
          const data = await res.json();
          if (stop) break;
          consecutivePollErrors = 0;

          if (data?.progress) {
            const progress = data.progress as UnlockJobProgress;
            setUnlockProgress(progress);
            if (!unlockStartedAt && progress.startedAtMs) {
              setUnlockStartedAt(progress.startedAtMs);
            }
            const phase = resolveUnlockPhase(progress, Date.now());
            const etaSec = estimateUnlockEtaSec(progress, unlockStartedAt || progress.startedAtMs, Date.now());
            setUnlockNotice({
              kind: "info",
              text: formatUnlockStatusText(progress, phase, etaSec),
              jobId: unlockJobId,
              updatedAtMs: Date.now(),
            });
            timeoutMs = resolveUnlockPollTimeoutMs(progress.totalTargets);
            saveUnlockJobSession({
              jobId: unlockJobId,
              placeIds: unlockJobPlaceIds,
              startedAtMs: progress.startedAtMs || startedAt,
              source: "leads",
            });
          }

          if (unlockJobPlaceIds.length > 0 && pollCount % UNLOCK_ENRICH_SYNC_EVERY_POLLS === 0) {
            const enriched = await dashboardEnrichedRequest(unlockJobPlaceIds);
            if (stop) break;
            mergeUpdatesIntoLeads(enriched as any);
            mergeUpdatesIntoHistoryResults(enriched as any);
          }

          if (data.status === "completed") {
            if (unlockJobPlaceIds.length > 0) {
              const enriched = await dashboardEnrichedRequest(unlockJobPlaceIds);
              if (stop) break;
              mergeUpdatesIntoLeads(enriched as any);
              mergeUpdatesIntoHistoryResults(enriched as any);
            }

            invalidate(["creditSummary", "analyticsSummary"]);
            setUnlockNotice({
              kind: "success",
              text: "E-posta kazıma tamamlandı.",
              jobId: unlockJobId,
              updatedAtMs: Date.now(),
            });
            clearUnlockJobSession(unlockJobId);
            setUnlockJobId(null);
            setUnlockJobPlaceIds([]);
            setUnlockProgress(null);
            setUnlockStartedAt(null);
            break;
          }

          if (data.status === "failed" || data.status === "missing") {
            setUnlockNotice({
              kind: "error",
              text: data.error || "E-posta kazıma işlemi tamamlanamadı.",
              jobId: unlockJobId,
              updatedAtMs: Date.now(),
            });
            clearUnlockJobSession(unlockJobId);
            setUnlockJobId(null);
            setUnlockJobPlaceIds([]);
            setUnlockProgress(null);
            setUnlockStartedAt(null);
            break;
          }
        } catch {
          consecutivePollErrors += 1;
          if (consecutivePollErrors >= 3) {
            setUnlockNotice({
              kind: "error",
              text: "Bağlantı dalgalanıyor. İşlem arka planda devam ediyor, tekrar deniyoruz.",
              jobId: unlockJobId,
              updatedAtMs: Date.now(),
            });
            consecutivePollErrors = 0;
          }
        }

        pollCount += 1;
        await new Promise((r) => setTimeout(r, UNLOCK_POLL_INTERVAL_MS));
      }
    };

    void poll();
    return () => {
      stop = true;
    };
  }, [
    getLeads,
    invalidate,
    mergeUpdatesIntoHistoryResults,
    mergeUpdatesIntoLeads,
    sseConnected,
    unlockJobId,
    unlockJobPlaceIds,
    unlockStartedAt,
  ]);

  const handleExport = async (format: ExportFormat) => {
    if (placeIds.length === 0) return;
    setBusy(`export:${format}`);
    setExportJobId(null);
    setExportStatus(null);
    try {
      const res = await dashboardStartExportRequest({ placeIds, format, includeEmails: true });
      setExportJobId(res.jobId);
      setExportStatus("pending");
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
    } catch (e: any) {
      alert(e?.message || "Export başlatılamadı.");
    } finally {
      setBusy(null);
    }
  };

  const loadHistoryResults = useCallback(async (id: string) => {
    setSelectedHistoryId(id);
    setHistoryResultsError(null);
    setHistoryResultsLoading(true);
    try {
      const res = await dashboardSearchHistoryResultsRequest(id);
      if ((res as any).success && (res as any).results) {
        setSelectedQuery({ city: (res as any).city, keyword: (res as any).keyword });
        setHistoryResults(((res as any).results?.places || []) as PlaceResult[]);
      } else if ((res as any).expired) {
        setSelectedQuery({ city: (res as any).city, keyword: (res as any).keyword });
        setHistoryResults([]);
        setHistoryResultsError((res as any).message || "Arama cache'i süresi dolmuş. Yeniden arama yapmanız gerekiyor.");
      } else {
        setHistoryResults([]);
        setHistoryResultsError("Arama sonucu yuklenemedi.");
      }
    } catch (e: any) {
      setHistoryResults([]);
      setHistoryResultsError(e?.message || "Arama sonucu yuklenemedi.");
    } finally {
      setHistoryResultsLoading(false);
    }
  }, []);

  useEffect(() => {
    const autoHistoryId = resolveAutoSelectedHistoryId({
      historyLoading,
      selectedHistoryId,
      filteredHistory: filteredHistory as Array<{ id?: string | null }>,
    });
    if (!autoHistoryId) return;
    void loadHistoryResults(autoHistoryId);
  }, [filteredHistory, historyLoading, loadHistoryResults, selectedHistoryId]);



  const handleUnlock = async (placeId: string) => {
    if (unlockJobId) {
      setUnlockNotice({
        kind: "info",
        text: "Önce devam eden e-posta kazıma işlemini tamamlayın.",
        jobId: unlockJobId,
        updatedAtMs: Date.now(),
      });
      return;
    }
    setBusy(`unlock:${placeId}`);
    setUnlockNotice(null);
    try {
      const res = await dashboardUnlockRequest([placeId]);

      if (!res.ok || res.error) {
        setUnlockNotice({
          kind: "error",
          text: res.error || "Mail kilidi açılamadı.",
          updatedAtMs: Date.now(),
        });
        return;
      }

      // optimistic
      mergeUpdatesIntoLeads([{ place_id: placeId, emailUnlocked: true }]);
      mergeUpdatesIntoHistoryResults([{ place_id: placeId, emailUnlocked: true }]);
      markPlaceIdsHighlighted([placeId]);

      if (res.jobId && res.enqueued > 0) {
        setUnlockJobId(res.jobId);
        setUnlockJobPlaceIds([placeId]);
        setUnlockProgress(null);
        setUnlockStartedAt(Date.now());
        setUnlockNotice({
          kind: "info",
          text: "E-posta kazıma kuyruğa alındı. Sonuçlar geldikçe listede güncellenecek.",
          jobId: res.jobId,
          updatedAtMs: Date.now(),
        });
        saveUnlockJobSession({
          jobId: res.jobId,
          placeIds: [placeId],
          startedAtMs: Date.now(),
          source: "leads",
        });
      } else {
        // pull current DB state — only for the unlocked place, not the full list
        const enriched = await dashboardEnrichedRequest([placeId]);
        mergeUpdatesIntoLeads(enriched as any);
        mergeUpdatesIntoHistoryResults(enriched as any);
        invalidate(["creditSummary", "analyticsSummary"]);
        clearUnlockJobSession();
        setUnlockNotice({
          kind: "success",
          text: "E-posta kazıma tamamlandı.",
          updatedAtMs: Date.now(),
        });
      }
    } catch (e: any) {
      setUnlockNotice({
        kind: "error",
        text: e?.message || "Mail kilidi açılamadı.",
        updatedAtMs: Date.now(),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-transparent">
            Potansiyel Müşteriler
          </h1>
          <p className="text-muted-foreground mt-1">
            Geçmiş aramalarınız ve kilidi açılmış lead'ler.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="text-xs text-foreground/70 dark:text-foreground/50 flex items-center gap-2">
            <Mail className="w-4 h-4 text-primary" />
            {historyResults.length} kayıt
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExport("csv")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60"
              )}
            >
              {busy === "export:csv" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              CSV
            </button>
            <button
              onClick={() => handleExport("xlsx")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60"
              )}
            >
              {busy === "export:xlsx" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              Excel
            </button>
            <button
              onClick={() => handleExport("json")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60"
              )}
            >
              {busy === "export:json" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileJson className="w-4 h-4" />}
              JSON
            </button>
          </div>

          {exportJobId ? (
            <div className="text-xs text-foreground/70 dark:text-foreground/50">
              Export: <span className="font-mono">{exportJobId}</span> ({exportStatus})
              {exportStatus === "completed" ? (
                <a
                  className="ml-2 text-primary hover:underline font-bold"
                  href={`/api/exports/${exportJobId}?download=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                >
                  indir
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {unlockNotice ? (
        <div
          className={cn(
            "rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3",
            unlockNotice.kind === "error" && "border border-red-500/20 bg-red-500/10 text-red-100",
            unlockNotice.kind === "success" && "border border-emerald-500/20 bg-emerald-500/10 text-emerald-100",
            unlockNotice.kind === "info" && "border border-blue-400/20 bg-blue-500/10 text-blue-100"
          )}
        >
          <div className="flex items-center gap-2">
            {unlockJobId ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : unlockNotice.kind === "error" ? (
              <AlertTriangle className="w-4 h-4" />
            ) : unlockNotice.kind === "success" ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Mail className="w-4 h-4" />
            )}
            <div className="flex flex-col gap-1">
              <span>{unlockNotice.text}</span>
              {unlockJobId ? (
                <span className="text-[11px] opacity-80">
                  Durum: {unlockPhase} • %{unlockProgressPercent}
                  {unlockLastUpdateSec !== null ? ` • Son güncelleme ${unlockLastUpdateSec} sn önce` : ""}
                  {` • ${formatEtaLabel(unlockEtaSec)}`}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unlockNotice.jobId ? <span className="font-mono opacity-80">{unlockNotice.jobId}</span> : null}
            {unlockNotice.kind === "error" ? (
              <button
                onClick={() => setUnlockNotice(null)}
                className="h-7 w-7 rounded-lg border border-red-300/30 text-red-100/80 hover:bg-red-500/20 flex items-center justify-center"
                aria-label="Kapat"
                title="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="space-y-6">
        {/* Left: Search History */}
        <div className="bg-white dark:bg-black/20 border border-border/40 dark:border-border/10 rounded-2xl p-5 backdrop-blur-md shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Search className="w-4 h-4 text-primary" />
              Gecmis Aramalar
            </div>
            <div className="text-xs text-foreground/70 dark:text-foreground/50 font-mono">
              {historyLoading ? "yukleniyor" : `${history.length} kayit`}
            </div>
          </div>

          <div className="mt-3">
            <input
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              placeholder="Ara: sehir veya kelime..."
              className="w-full h-10 rounded-xl bg-white dark:bg-black/30 border border-border/40 dark:border-border/10 px-3 text-sm text-foreground/80 placeholder:text-foreground/60 dark:placeholder:text-foreground/40 outline-none focus:ring-2 focus:ring-primary/30 shadow-sm"
            />
          </div>

          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {historyLoading ? (
              <div className="text-sm text-foreground/60 dark:text-foreground/40">Yukleniyor...</div>
            ) : filteredHistory.length === 0 ? (
              <div className="text-sm text-foreground/60 dark:text-foreground/40">Kayit yok.</div>
            ) : (
              filteredHistory.map((h: any) => (
                <button
                  key={h.id}
                  onClick={() => loadHistoryResults(h.id)}
                  className={cn(
                    "shrink-0 min-w-[260px] text-left rounded-2xl border transition-all p-4 shadow-sm",
                    selectedHistoryId === h.id
                      ? "bg-primary/5 border-primary/30 ring-1 ring-primary/20"
                      : "bg-white dark:bg-white/5 border-border/40 dark:border-border/10 hover:bg-gray-50 dark:hover:bg-white/10 hover:border-border/60 dark:hover:border-border/20"
                  )}
                  title="Cache'den acilir, kredi dusmez."
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-black text-foreground line-clamp-1">{h.keyword}</div>
                      <div className="mt-1 text-[11px] text-foreground/45 line-clamp-1">{h.city}</div>
                    </div>
                    <div className="shrink-0 text-[11px] text-foreground/60 font-mono">
                      {typeof h.resultCount === "number" ? `${h.resultCount}` : "—"}
                    </div>
                  </div>
                  <div className="mt-3 text-[11px] text-foreground/35 font-mono">
                    {h.createdAt ? new Date(h.createdAt).toLocaleString() : ""}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right: Heatmap + Results from selected history */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-black/20 border border-border/40 dark:border-border/10 rounded-2xl p-5 backdrop-blur-md shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-foreground">Is Haritasi (Heatmap)</div>
              <div className="text-xs text-foreground/70 dark:text-foreground/50 font-mono">
                {selectedQuery ? `${selectedQuery.keyword} • ${selectedQuery.city}` : "—"}
              </div>
            </div>

            {historyResultsError ? (
              <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {historyResultsError}
              </div>
            ) : null}

            <div className="mt-4">
              {historyResultsBodyState === "loading" ? (
                <div className="h-[420px] rounded-2xl border border-border/40 dark:border-border/10 bg-gray-50 dark:bg-black/30 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-foreground/60" />
                </div>
              ) : historyResultsBodyState === "error" ? (
                <div className="h-[420px] rounded-2xl border border-red-500/20 bg-red-500/10 flex items-center justify-center text-sm text-red-200 px-4 text-center">
                  {historyResultsError || "Arama sonucu yuklenemedi."}
                </div>
              ) : historyResultsBodyState === "no_selection" || historyResultsBodyState === "empty" ? (
                <div className="h-[420px] rounded-2xl border border-border/40 dark:border-border/10 bg-gray-50 dark:bg-black/30 flex items-center justify-center text-sm text-foreground/70 dark:text-foreground/50">
                  {historyResultsEmptyMessage}
                </div>
              ) : (
                <div className="h-[420px]">
                  <AnalyticsMap results={historyResults} />
                </div>
              )}
            </div>


          </div>

          <div className="bg-white dark:bg-black/20 border border-border/40 dark:border-border/10 rounded-2xl backdrop-blur-md shadow-sm overflow-hidden">
            <div className="p-4 bg-gray-50 dark:bg-white/5 flex items-center justify-between gap-3 border-b border-border/30 dark:border-border/5">
              <div className="text-sm font-bold text-foreground">Arama Sonuclari</div>
              <div className="text-xs text-foreground/70 dark:text-foreground/50 font-mono">
                {historyResultsCountLabel}
              </div>
            </div>

            <div className="max-h-[60vh] overflow-y-auto divide-y divide-white/5">
              {historyResultsBodyState === "loading" ? (
                <LeadSkeletonList count={4} />
              ) : historyResultsBodyState === "error" ? (
                <div className="p-6 text-sm text-red-200">{historyResultsError || "Arama sonucu yuklenemedi."}</div>
              ) : historyResultsBodyState === "no_selection" || historyResultsBodyState === "empty" ? (
                <div className="p-6 text-sm text-foreground/60 dark:text-foreground/40">{historyResultsEmptyMessage}</div>
              ) : (
                historyResults.map((p) => (
                  <div
                    key={p.place_id}
                    className={cn(
                      "p-4 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors",
                      highlightedPlaceIds.includes(p.place_id) && "bg-emerald-500/10 dark:bg-emerald-500/20 ring-1 ring-emerald-400/30"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-black text-foreground line-clamp-1">{p.name}</div>
                        <div className="mt-1 text-[11px] text-foreground/60 dark:text-foreground/40 line-clamp-1">{p.formatted_address || "—"}</div>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-foreground/60">
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-primary" />
                            {resolveVisiblePhone(p) || "Telefon yok"}
                          </span>
                          <span className="inline-flex items-center gap-1.5 max-w-full">
                            <Globe className="w-3 h-3 text-primary" />
                            {p.website ? (
                              <a
                                href={p.website}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary/90 hover:text-primary underline-offset-2 hover:underline truncate max-w-[260px]"
                              >
                                {resolveWebsiteDisplay(p.website)}
                              </a>
                            ) : (
                              <span>Website yok</span>
                            )}
                          </span>
                        </div>
                        <div className="mt-2 text-xs text-foreground/60">
                          <LeadEmailCell place={p} reducedMotion={reducedWaitMotion} />
                        </div>
                        <div className="mt-2 text-[11px] text-foreground/50 dark:text-foreground/30 font-mono">
                          {p.scrapeStatus ? `scrape: ${p.scrapeStatus}` : ""}
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        <button
                          onClick={() => handleUnlock(p.place_id)}
                          disabled={busy !== null || Boolean(p.emailUnlocked) || Boolean(unlockJobId)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all",
                            p.emailUnlocked
                              ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 cursor-default"
                              : "bg-primary text-foreground hover:bg-primary/90 disabled:opacity-60"
                          )}
                          title={p.emailUnlocked ? "Acik" : "3 kredi"}
                        >
                          {p.emailUnlocked ? "Acik" : unlockJobPlaceIds.includes(p.place_id) ? "Isleniyor" : unlockJobId ? "Sirada" : "Mail Ac"}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

function LeadSkeletonRow() {
  return (
    <div className="p-4 animate-pulse">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="h-4 w-2/5 rounded-lg bg-white dark:bg-white/10" />
          <div className="h-3 w-3/5 rounded-lg bg-white dark:bg-white/5" />
          <div className="flex items-center gap-3">
            <div className="h-3 w-24 rounded-lg bg-white dark:bg-white/5" />
            <div className="h-3 w-32 rounded-lg bg-white dark:bg-white/5" />
          </div>
          <div className="h-3 w-28 rounded-lg bg-foreground/8" />
        </div>
        <div className="shrink-0">
          <div className="h-7 w-16 rounded-lg bg-white dark:bg-white/10" />
        </div>
      </div>
    </div>
  );
}

function LeadSkeletonList({ count = 6 }: { count?: number }) {
  return (
    <div className="divide-y divide-white/5">
      {Array.from({ length: count }, (_, i) => (
        <LeadSkeletonRow key={i} />
      ))}
    </div>
  );
}

function LeadEmailCell({ place, reducedMotion = false }: { place: PlaceResult; reducedMotion?: boolean }) {
  if (!place.emailUnlocked) {
    if (place.maskedEmails && place.maskedEmails.length > 0) {
      return <span className="text-foreground/60 blur-[1px]">{place.maskedEmails[0]}</span>;
    }
    return <span className="text-foreground/60 dark:text-foreground/40 italic">kilitli</span>;
  }

  const emails = place.emails || [];
  if (emails.length > 0) {
    return <span className="text-emerald-300">{emails[0]}</span>;
  }

  const state = resolveUnlockedEmptyEmailState(place.scrapeStatus);
  if (state === "loading") {
    return (
      <EnrichmentWaitBadge
        compact
        label="Kaziliyor..."
        detail="Iletisim sayfalari taraniyor"
        reducedMotion={reducedMotion}
        className="border-primary/30 bg-primary/10 text-primary"
      />
    );
  }
  if (state === "queued") return <span className="text-foreground/70 dark:text-foreground/50">Sirada / Kuyrukta</span>;
  if (state === "failed") return <span className="text-amber-300" title={place.scrapeFailureCode || ""}>{resolveFailureLabel(place.scrapeFailureCode)}</span>;
  if (state === "skipped") return <span className="text-foreground/45" title={place.scrapeFailureCode || ""}>{resolveFailureLabel(place.scrapeFailureCode)}</span>;
  return <span className="text-foreground/60 dark:text-foreground/40">Bulunamadi</span>;
}
