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
  FileText,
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
  dashboardSearchHistoryResultsRequest,
  dashboardSearchRequest,
  dashboardStartExportRequest,
  dashboardStartVisualExportRequest,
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
  resolveInitialUnlockJobState,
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
import {
  mergePlacesWithChangedIds,
  resolveVisiblePhone,
} from "@/app/dashboard/place-utils";
import { useEnrichmentSSE } from "@/app/dashboard/use-enrichment-sse";
import { useJobStatusPolling } from "@/app/dashboard/use-job-status-polling";
import {
  getExportEmailPolicyText,
  getStandardExportCreditCost,
  getUnlockContactCreditCost,
} from "@/lib/constants/pricing";
import type { DashboardSearchHistoryItem } from "@/lib/dashboard/types";
import { resolveFailureLabel } from "@/lib/ui/failure-labels";
import { useNowTick } from "@/hooks/use-now-tick";

type ExportFormat = "csv" | "xlsx" | "json";
type VisualExportFormat = "png" | "pdf";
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
type ActionNotice = {
  kind: "info" | "success" | "error";
  text: string;
  updatedAtMs: number;
};
const UNLOCK_POLL_BASE_TIMEOUT_MS = 5 * 60 * 1000;
const UNLOCK_POLL_MAX_TIMEOUT_MS = 30 * 60 * 1000;
const UNLOCK_POLL_PER_TARGET_MS = 20 * 1000;
const UNLOCK_POLL_INTERVAL_MS = Math.max(
  2500,
  Number(process.env.NEXT_PUBLIC_UNLOCK_POLL_INTERVAL_MS || 5000),
);
const UNLOCK_ENRICH_SYNC_EVERY_POLLS = Math.max(
  4,
  Number(process.env.NEXT_PUBLIC_UNLOCK_ENRICH_SYNC_EVERY_POLLS || 6),
);
const UNLOCK_PROGRESS_TICK_MS = Math.max(
  500,
  Number(process.env.NEXT_PUBLIC_UNLOCK_PROGRESS_TICK_MS || 1000),
);

function resolveUnlockPollTimeoutMs(totalTargets?: number): number {
  if (!Number.isFinite(totalTargets) || !totalTargets || totalTargets <= 0) {
    return UNLOCK_POLL_BASE_TIMEOUT_MS;
  }
  const fromTargets = totalTargets * UNLOCK_POLL_PER_TARGET_MS;
  return Math.max(
    UNLOCK_POLL_BASE_TIMEOUT_MS,
    Math.min(UNLOCK_POLL_MAX_TIMEOUT_MS, fromTargets),
  );
}

function formatEtaLabel(etaSec: number | null): string {
  if (etaSec === null) return "ETA calculating";
  if (etaSec <= 0) return "ETA complete";
  const minutes = Math.floor(etaSec / 60);
  const seconds = etaSec % 60;
  if (minutes <= 0) return `ETA ~${seconds}s`;
  return `ETA ~${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}

function resolveWebsiteDisplay(website?: string): string | null {
  const raw = (website || "").trim();
  if (!raw) return null;
  return raw.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

function resolveReadyEmailCount(places: PlaceResult[]): number {
  return places.filter(
    (place) => Boolean(place.emailUnlocked) && Array.isArray(place.emails) && place.emails.length > 0,
  ).length;
}

const AnalyticsMap = dynamic(
  () => import("@/components/AnalyticsMap").then((mod) => mod.AnalyticsMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[420px] rounded-2xl border border-border/10 bg-black/30 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-foreground/60" />
      </div>
    ),
  },
);

export default function LeadsPage() {
  const { getLeads, getSearchHistory, invalidate } = useDashboardData();
  const initialUnlockSession = useMemo(
    () => resolveInitialUnlockJobState(),
    [],
  );
  const [leads, setLeads] = useState<PlaceResult[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<SearchHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyFilter, setHistoryFilter] = useState("");

  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(
    null,
  );
  const [selectedQuery, setSelectedQuery] = useState<{
    city: string;
    keyword: string;
  } | null>(null);
  const [historyResults, setHistoryResults] = useState<PlaceResult[]>([]);

  const [historyResultsLoading, setHistoryResultsLoading] = useState(false);
  const [historyResultsError, setHistoryResultsError] = useState<string | null>(
    null,
  );

  const [exportJobId, setExportJobId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [visualExportJobId, setVisualExportJobId] = useState<string | null>(
    null,
  );
  const [visualExportStatus, setVisualExportStatus] = useState<string | null>(
    null,
  );
  const [unlockJobId, setUnlockJobId] = useState<string | null>(
    initialUnlockSession?.jobId ?? null,
  );
  const [unlockJobPlaceIds, setUnlockJobPlaceIds] = useState<string[]>(
    initialUnlockSession?.placeIds ?? [],
  );
  const [unlockProgress, setUnlockProgress] =
    useState<UnlockJobProgress | null>(initialUnlockSession?.progress ?? null);
  const [unlockNotice, setUnlockNotice] = useState<UnlockNotice | null>(null);
  const [actionNotice, setActionNotice] = useState<ActionNotice | null>(null);
  const [unlockStartedAt, setUnlockStartedAt] = useState<number | null>(
    initialUnlockSession?.startedAtMs ?? null,
  );

  const unlockJobPlaceIdsRef = useRef<string[]>(
    initialUnlockSession?.placeIds ?? [],
  );
  useEffect(() => {
    unlockJobPlaceIdsRef.current = unlockJobPlaceIds;
  }, [unlockJobPlaceIds]);

  const [highlightedPlaceIds, setHighlightedPlaceIds] = useState<string[]>([]);
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const restoreAppliedRef = useRef(false);
  const nowMs = useNowTick(Boolean(unlockJobId), UNLOCK_PROGRESS_TICK_MS);
  const { status: polledExportStatus, error: polledExportError } =
    useJobStatusPolling(exportJobId ? `/api/exports/${exportJobId}` : null);
  const { status: polledVisualExportStatus, error: polledVisualExportError } =
    useJobStatusPolling(
      visualExportJobId ? `/api/visual-exports/${visualExportJobId}` : null,
    );

  useEffect(() => {
    let cancelled = false;
    getLeads({ limit: 150 }).then((items) => {
      if (cancelled) return;
      setLeads(items || []);
    });
    return () => {
      cancelled = true;
    };
  }, [getLeads]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    getSearchHistory({ limit: 30, offset: 0 })
      .then((page) => {
        if (cancelled) return;
        setHistory(page.items as any);
        setHistoryTotal(page.total || 0);
        setHistoryOffset(page.nextOffset || 0);
        setHistoryHasMore(Boolean(page.hasMore));
      })
      .finally(() => {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [getSearchHistory]);

  const placeIds = useMemo(
    () => historyResults.map((l) => l.place_id).filter(Boolean),
    [historyResults],
  );
  const inventoryPlaceIds = useMemo(
    () => leads.map((lead) => lead.place_id).filter(Boolean),
    [leads],
  );
  const inventoryPreview = useMemo(() => leads.slice(0, 8), [leads]);
  const snapshotReadyEmailCount = useMemo(
    () => resolveReadyEmailCount(historyResults),
    [historyResults],
  );
  const inventoryReadyEmailCount = useMemo(
    () => resolveReadyEmailCount(leads),
    [leads],
  );
  const exportCreditCost = getStandardExportCreditCost();
  const unlockCreditCost = getUnlockContactCreditCost(1);
  const exportEmailPolicyText = getExportEmailPolicyText();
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
    [
      historyResults.length,
      historyResultsError,
      historyResultsLoading,
      selectedHistoryId,
    ],
  );
  const historyResultsCountLabel = useMemo(
    () =>
      resolveHistoryResultsCountLabel({
        loading: historyResultsLoading,
        selectedHistoryId,
        resultCount: historyResults.length,
      }),
    [historyResults.length, historyResultsLoading, selectedHistoryId],
  );
  const historyResultsEmptyMessage = useMemo(
    () => resolveHistoryResultsEmptyMessage(historyResultsBodyState),
    [historyResultsBodyState],
  );

  const markPlaceIdsHighlighted = useCallback((placeIds: string[]) => {
    const uniqueIds = Array.from(new Set(placeIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;
    setHighlightedPlaceIds((prev) =>
      Array.from(new Set([...prev, ...uniqueIds])),
    );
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

  const mergeUpdatesIntoLeads = useCallback(
    (updates: Partial<PlaceResult>[]) => {
      if (!updates.length) return;
      setLeads((current) => {
        const next = mergePlacesWithChangedIds(current, updates);
        if (next.changedIds.length > 0)
          markPlaceIdsHighlighted(next.changedIds);
        return next.merged;
      });
    },
    [markPlaceIdsHighlighted],
  );

  const mergeUpdatesIntoHistoryResults = useCallback(
    (updates: Partial<PlaceResult>[]) => {
      if (!updates.length) return;
      setHistoryResults((current) => {
        const next = mergePlacesWithChangedIds(current, updates);
        if (next.changedIds.length > 0)
          markPlaceIdsHighlighted(next.changedIds);
        return next.merged;
      });
    },
    [markPlaceIdsHighlighted],
  );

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
        const enriched = await dashboardEnrichedRequest(currentPlaceIds).catch(
          () => [],
        );
        mergeUpdatesIntoLeads(enriched as any);
        mergeUpdatesIntoHistoryResults(enriched as any);
      }
      clearUnlockJobSession(unlockJobId!);
      setUnlockNotice({
        kind: "success",
        text: "Email enrichment completed.",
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
        text:
          refundAmount > 0
            ? `The job was canceled. ${refundAmount} credits were refunded for ${refundedPlaces} sites.`
            : "The job was canceled.",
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
    [unlockProgress, nowMs],
  );
  const unlockEtaSec = useMemo(
    () => estimateUnlockEtaSec(unlockProgress, unlockStartedAt, nowMs),
    [unlockProgress, unlockStartedAt, nowMs],
  );
  const unlockProgressPercent = useMemo(
    () => resolveUnlockPercent(unlockProgress),
    [unlockProgress],
  );
  const unlockLastUpdateSec = useMemo(
    () => secondsSinceLastProgress(unlockProgress, nowMs),
    [unlockProgress, nowMs],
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
    const restored = resolveInitialUnlockJobState();
    if (!restored) return;
    setUnlockJobId((current) => current ?? restored.jobId);
    setUnlockJobPlaceIds((current) =>
      current.length > 0 ? current : restored.placeIds,
    );
    setUnlockStartedAt((current) => current ?? restored.startedAtMs);
    if (restored.progress) {
      setUnlockProgress((current) => current ?? restored.progress);
    }
    setUnlockNotice({
      kind: "info",
      text: "Background email enrichment was restored.",
      jobId: restored.jobId,
      updatedAtMs: Date.now(),
    });
  }, []);

  useEffect(() => {
    if (unlockNotice?.kind !== "success") return;
    const timer = setTimeout(() => {
      setUnlockNotice((current) =>
        current?.kind === "success" ? null : current,
      );
    }, 8000);
    return () => clearTimeout(timer);
  }, [unlockNotice]);

  useEffect(() => {
    if (!polledExportStatus) return;
    setExportStatus(polledExportStatus);
    if (polledExportStatus === "completed") {
      setActionNotice({
        kind: "success",
        text: "Data export is ready. Only already unlocked and existing emails were included in the file.",
        updatedAtMs: Date.now(),
      });
    } else if (polledExportStatus === "failed") {
      setActionNotice({
        kind: "error",
        text: polledExportError || "Export could not be completed.",
        updatedAtMs: Date.now(),
      });
    }
  }, [polledExportError, polledExportStatus]);

  useEffect(() => {
    if (!polledVisualExportStatus) return;
    setVisualExportStatus(polledVisualExportStatus);
    if (polledVisualExportStatus === "completed") {
      setActionNotice({
        kind: "success",
        text: "Visual export is ready. The download link is active.",
        updatedAtMs: Date.now(),
      });
    } else if (polledVisualExportStatus === "failed") {
      setActionNotice({
        kind: "error",
        text: polledVisualExportError || "Visual export could not be completed.",
        updatedAtMs: Date.now(),
      });
    }
  }, [polledVisualExportError, polledVisualExportStatus]);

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
            text: "The job is still running and results are processing in the background. Refresh the page shortly.",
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
          const res = await fetch(`/api/jobs/${unlockJobId}`, {
            cache: "no-store",
          });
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
            const etaSec = estimateUnlockEtaSec(
              progress,
              unlockStartedAt || progress.startedAtMs,
              Date.now(),
            );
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

          if (
            unlockJobPlaceIds.length > 0 &&
            pollCount % UNLOCK_ENRICH_SYNC_EVERY_POLLS === 0
          ) {
            const enriched = await dashboardEnrichedRequest(unlockJobPlaceIds);
            if (stop) break;
            mergeUpdatesIntoLeads(enriched as any);
            mergeUpdatesIntoHistoryResults(enriched as any);
          }

          if (data.status === "completed") {
            if (unlockJobPlaceIds.length > 0) {
              const enriched =
                await dashboardEnrichedRequest(unlockJobPlaceIds);
              if (stop) break;
              mergeUpdatesIntoLeads(enriched as any);
              mergeUpdatesIntoHistoryResults(enriched as any);
            }

            invalidate(["creditSummary", "analyticsSummary"]);
            setUnlockNotice({
              kind: "success",
              text: "Email enrichment completed.",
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
              text: data.error || "Email enrichment could not be completed.",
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
              text: "Connection is unstable. The job is still running in the background and we are retrying.",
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

  const handleExport = async (
    format: ExportFormat,
    targetPlaceIds: string[] = placeIds,
    scope: "snapshot" | "inventory" = "snapshot",
  ) => {
    if (targetPlaceIds.length === 0) return;
    setBusy(`export:${scope}:${format}`);
    setActionNotice(null);
    setExportJobId(null);
    setExportStatus(null);
    setVisualExportJobId(null);
    setVisualExportStatus(null);
    try {
      const res = await dashboardStartExportRequest({
        placeIds: targetPlaceIds,
        format,
        includeEmails: true,
      });
      setExportJobId(res.jobId);
      setExportStatus("pending");
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
    } catch (e: any) {
      setActionNotice({
        kind: "error",
        text: e?.message || "Export could not be started.",
        updatedAtMs: Date.now(),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleVisualExport = async (
    format: VisualExportFormat,
    targetPlaceIds: string[] = placeIds,
    scope: "snapshot" | "inventory" = "snapshot",
  ) => {
    if (targetPlaceIds.length === 0) return;
    setBusy(`visual:${scope}:${format}`);
    setActionNotice(null);
    setExportJobId(null);
    setExportStatus(null);
    setVisualExportJobId(null);
    setVisualExportStatus(null);
    try {
      const res = await dashboardStartVisualExportRequest({
        placeIds: targetPlaceIds,
        format,
      });
      setVisualExportJobId(res.jobId);
      setVisualExportStatus("pending");
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
    } catch (e: any) {
      setActionNotice({
        kind: "error",
        text: e?.message || "Visual export could not be started.",
        updatedAtMs: Date.now(),
      });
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
        setSelectedQuery({
          city: (res as any).city,
          keyword: (res as any).keyword,
        });
        setHistoryResults(
          ((res as any).results?.places || []) as PlaceResult[],
        );
      } else if ((res as any).expired) {
        setSelectedQuery({
          city: (res as any).city,
          keyword: (res as any).keyword,
        });
        setHistoryResults([]);
        setHistoryResultsError(
          (res as any).message ||
            "Search cache expired. Please run the search again.",
        );
      } else {
        setHistoryResults([]);
        setHistoryResultsError("Search result could not be loaded.");
      }
    } catch (e: any) {
      setHistoryResults([]);
      setHistoryResultsError(e?.message || "Search result could not be loaded.");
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

  const handleLoadMoreHistory = useCallback(async () => {
    if (historyLoadingMore || !historyHasMore) return;
    setHistoryLoadingMore(true);
    try {
      const page = await getSearchHistory({
        limit: 30,
        offset: historyOffset,
      });
      setHistory((current) => [...current, ...(page.items as any)]);
      setHistoryTotal(page.total || 0);
      setHistoryOffset(page.nextOffset || historyOffset);
      setHistoryHasMore(Boolean(page.hasMore));
    } finally {
      setHistoryLoadingMore(false);
    }
  }, [getSearchHistory, historyHasMore, historyLoadingMore, historyOffset]);

  const handleUnlock = async (placeId: string) => {
    if (unlockJobId) {
      setUnlockNotice({
        kind: "info",
        text: "Finish the current email enrichment job first.",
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
          text: res.error || "Email unlock could not be completed.",
          updatedAtMs: Date.now(),
        });
        return;
      }

      // optimistic
      mergeUpdatesIntoLeads([{ place_id: placeId, emailUnlocked: true }]);
      mergeUpdatesIntoHistoryResults([
        { place_id: placeId, emailUnlocked: true },
      ]);
      markPlaceIdsHighlighted([placeId]);

      if (res.jobId && res.enqueued > 0) {
        setUnlockJobId(res.jobId);
        setUnlockJobPlaceIds([placeId]);
        setUnlockProgress(null);
        setUnlockStartedAt(Date.now());
        setUnlockNotice({
          kind: "info",
          text: "Email enrichment was queued. The list will update as results arrive.",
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
          text: "Email enrichment completed.",
          updatedAtMs: Date.now(),
        });
      }
    } catch (e: any) {
      setUnlockNotice({
        kind: "error",
        text: e?.message || "Email unlock could not be completed.",
        updatedAtMs: Date.now(),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="hidden flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-transparent">
            Potential Customers
          </h1>
          <p className="text-muted-foreground mt-1">
            Your search history and unlocked leads.
          </p>
          <p className="mt-1 text-xs text-foreground/50">
            Unlocked inventory and search snapshot results are now handled
            separately.
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="text-xs text-foreground/50 flex items-center gap-2">
            <Mail className="w-4 h-4 text-primary" />
            {historyResults.length} records
            <span className="ml-2 rounded-full border border-border/10 bg-white/5 px-2 py-1">
              inventory {inventoryPlaceIds.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExport("csv", placeIds, "snapshot")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
              )}
            >
              {busy === "export:snapshot:csv" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Snapshot CSV
            </button>
            <button
              onClick={() => handleExport("xlsx", placeIds, "snapshot")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
              )}
            >
              {busy === "export:snapshot:xlsx" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              Snapshot Excel
            </button>
            <button
              onClick={() => handleExport("json", placeIds, "snapshot")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
              )}
            >
              {busy === "export:snapshot:json" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileJson className="w-4 h-4" />
              )}
              Snapshot JSON
            </button>
            <button
              onClick={() => handleVisualExport("png", placeIds, "snapshot")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
              )}
            >
              {busy === "visual:snapshot:png" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Snapshot PNG
            </button>
            <button
              onClick={() => handleVisualExport("pdf", placeIds, "snapshot")}
              disabled={busy !== null || placeIds.length === 0}
              className={cn(
                "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
                "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
              )}
            >
              {busy === "visual:snapshot:pdf" ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              Snapshot PDF
            </button>
          </div>

          {exportJobId ? (
            <div className="text-xs text-foreground/50">
              Export: <span className="font-mono">{exportJobId}</span> (
              {exportStatus})
              {exportStatus === "completed" ? (
                <a
                  className="ml-2 text-primary hover:underline font-bold"
                  href={`/api/exports/${exportJobId}?download=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                >
                  download
                </a>
              ) : null}
            </div>
          ) : null}

          {visualExportJobId ? (
            <div className="text-xs text-foreground/50">
              Map Export:{" "}
              <span className="font-mono">{visualExportJobId}</span> (
              {visualExportStatus})
              {visualExportStatus === "completed" ? (
                <a
                  className="ml-2 text-primary hover:underline font-bold"
                  href={`/api/visual-exports/${visualExportJobId}?download=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                >
                  download
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="max-w-2xl">
          <h1 className="bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-3xl font-bold text-transparent">
            Potential Customers
          </h1>
          <p className="mt-1 text-muted-foreground">
            Your search history and unlocked leads are shown on one screen.
          </p>
          <p className="mt-1 text-xs text-foreground/50">
            Snapshot results and unlocked inventory are shown separately. Export does not search for new emails; it only downloads existing data.
          </p>
        </div>

        <div className="w-full max-w-5xl space-y-3">
          <div className="flex flex-wrap justify-end gap-2 text-xs text-foreground/60">
            <span className="rounded-full border border-border/10 bg-white/5 px-3 py-1">
              snapshot {historyResults.length}
            </span>
            <span className="rounded-full border border-border/10 bg-white/5 px-3 py-1">
              inventory {inventoryPlaceIds.length}
            </span>
            <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-emerald-200">
              ready emails {snapshotReadyEmailCount}
            </span>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-2xl border border-border/10 bg-black/20 p-4 backdrop-blur-md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-foreground">Data Export</div>
                  <p className="mt-1 text-xs text-foreground/55">
                    Downloads the selected snapshot records as CSV, Excel, or JSON.
                  </p>
                  <p className="mt-1 text-xs text-foreground/40">{exportEmailPolicyText}</p>
                </div>
                <span className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                  {exportCreditCost} credits
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-foreground/55">
                <span className="rounded-full border border-border/10 bg-white/5 px-2 py-1">
                  {placeIds.length} records
                </span>
                <span className="rounded-full border border-border/10 bg-white/5 px-2 py-1">
                  {snapshotReadyEmailCount} emails included in file
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => handleExport("csv", placeIds, "snapshot")}
                  disabled={busy !== null || placeIds.length === 0}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all",
                    "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
                  )}
                >
                  {busy === "export:snapshot:csv" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  CSV
                </button>
                <button
                  onClick={() => handleExport("xlsx", placeIds, "snapshot")}
                  disabled={busy !== null || placeIds.length === 0}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all",
                    "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
                  )}
                >
                  {busy === "export:snapshot:xlsx" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                  Excel
                </button>
                <button
                  onClick={() => handleExport("json", placeIds, "snapshot")}
                  disabled={busy !== null || placeIds.length === 0}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all",
                    "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
                  )}
                >
                  {busy === "export:snapshot:json" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileJson className="h-4 w-4" />
                  )}
                  JSON
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-border/10 bg-black/20 p-4 backdrop-blur-md">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-foreground">Map Export</div>
                  <p className="mt-1 text-xs text-foreground/55">
                    Downloads a PNG or PDF heatmap for the selected snapshot.
                  </p>
                  <p className="mt-1 text-xs text-foreground/40">
                    Map export only uses location data. It does not search for emails or trigger unlocks.
                  </p>
                </div>
                <span className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                  {exportCreditCost} credits
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-foreground/55">
                <span className="rounded-full border border-border/10 bg-white/5 px-2 py-1">
                  {placeIds.length} points
                </span>
                <span className="rounded-full border border-border/10 bg-white/5 px-2 py-1">
                  standard export cost
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => handleVisualExport("png", placeIds, "snapshot")}
                  disabled={busy !== null || placeIds.length === 0}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all",
                    "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
                  )}
                >
                  {busy === "visual:snapshot:png" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  PNG
                </button>
                <button
                  onClick={() => handleVisualExport("pdf", placeIds, "snapshot")}
                  disabled={busy !== null || placeIds.length === 0}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all",
                    "bg-foreground text-background hover:opacity-90 disabled:opacity-60",
                  )}
                >
                  {busy === "visual:snapshot:pdf" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                  PDF
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 text-xs text-foreground/50">
            {exportJobId ? (
              <div>
                Data Export: <span className="font-mono">{exportJobId}</span> ({exportStatus})
                {exportStatus === "completed" ? (
                  <a
                    className="ml-2 font-bold text-primary hover:underline"
                    href={`/api/exports/${exportJobId}?download=true`}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                  >
                    download
                  </a>
                ) : null}
              </div>
            ) : null}

            {visualExportJobId ? (
              <div>
                Map Export: <span className="font-mono">{visualExportJobId}</span> ({visualExportStatus})
                {visualExportStatus === "completed" ? (
                  <a
                    className="ml-2 font-bold text-primary hover:underline"
                    href={`/api/visual-exports/${visualExportJobId}?download=true`}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                  >
                    download
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {unlockNotice ? (
        <div
          className={cn(
            "rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3",
            unlockNotice.kind === "error" &&
              "border border-red-500/20 bg-red-500/10 text-red-100",
            unlockNotice.kind === "success" &&
              "border border-emerald-500/20 bg-emerald-500/10 text-emerald-100",
            unlockNotice.kind === "info" &&
              "border border-blue-400/20 bg-blue-500/10 text-blue-100",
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
                  Status: {unlockPhase} • %{unlockProgressPercent}
                  {unlockLastUpdateSec !== null
                    ? ` • Updated ${unlockLastUpdateSec}s ago`
                    : ""}
                  {` • ${formatEtaLabel(unlockEtaSec)}`}
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unlockNotice.jobId ? (
              <span className="font-mono opacity-80">{unlockNotice.jobId}</span>
            ) : null}
            {unlockNotice.kind === "error" ? (
              <button
                onClick={() => setUnlockNotice(null)}
                className="h-7 w-7 rounded-lg border border-red-300/30 text-red-100/80 hover:bg-red-500/20 flex items-center justify-center"
                aria-label="Close"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {actionNotice ? (
        <div
          className={cn(
            "rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3",
            actionNotice.kind === "error" &&
              "border border-red-500/20 bg-red-500/10 text-red-100",
            actionNotice.kind === "success" &&
              "border border-emerald-500/20 bg-emerald-500/10 text-emerald-100",
            actionNotice.kind === "info" &&
              "border border-blue-400/20 bg-blue-500/10 text-blue-100",
          )}
        >
          <div className="flex items-center gap-2">
            {actionNotice.kind === "error" ? (
              <AlertTriangle className="w-4 h-4" />
            ) : actionNotice.kind === "success" ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Mail className="w-4 h-4" />
            )}
            <span>{actionNotice.text}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="h-7 w-7 rounded-lg border border-white/15 text-current/80 hover:bg-white/10 flex items-center justify-center"
            aria-label="Close"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      <div className="space-y-6">
        <div className="bg-black/20 border border-border/10 rounded-2xl p-5 backdrop-blur-md shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Mail className="w-4 h-4 text-primary" />
                Unlocked Inventory
              </div>
              <p className="mt-2 text-sm text-foreground/60">
                This section only shows unlocked leads. Snapshot
                results remain separately in search history.
              </p>
              <p className="mt-1 text-xs text-foreground/45">
                {inventoryReadyEmailCount} records have email ready. Unlocking a new record costs {unlockCreditCost} credits per record.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() =>
                  handleExport("csv", inventoryPlaceIds, "inventory")
                }
                disabled={busy !== null || inventoryPlaceIds.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-sm font-bold text-background transition-all hover:opacity-90 disabled:opacity-60"
              >
                {busy === "export:inventory:csv" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Inventory CSV
              </button>
              <button
                onClick={() =>
                  handleExport("xlsx", inventoryPlaceIds, "inventory")
                }
                disabled={busy !== null || inventoryPlaceIds.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-sm font-bold text-background transition-all hover:opacity-90 disabled:opacity-60"
              >
                {busy === "export:inventory:xlsx" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                Inventory Excel
              </button>
              <button
                onClick={() =>
                  handleVisualExport("pdf", inventoryPlaceIds, "inventory")
                }
                disabled={busy !== null || inventoryPlaceIds.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm font-bold text-foreground transition-all hover:bg-white/10 disabled:opacity-60"
              >
                {busy === "visual:inventory:pdf" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileText className="w-4 h-4" />
                )}
                Inventory PDF
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {inventoryPreview.length > 0 ? (
              inventoryPreview.map((lead) => (
                <div
                  key={lead.place_id}
                  className="rounded-2xl border border-border/10 bg-white/5 p-4"
                >
                  <div className="line-clamp-1 text-sm font-black text-foreground">
                    {lead.name}
                  </div>
                  <div className="mt-1 line-clamp-2 text-xs text-foreground/45">
                    {lead.formatted_address || "-"}
                  </div>
                  <div className="mt-3 text-xs text-foreground/65">
                    <LeadEmailCell place={lead} reducedMotion={false} />
                  </div>
                </div>
              ))
            ) : (
              <div className="md:col-span-2 xl:col-span-4 rounded-2xl border border-border/10 bg-white/5 px-4 py-6 text-sm text-foreground/45">
                There are no unlocked inventory records yet.
              </div>
            )}
          </div>
        </div>

        {/* Left: Search History */}
        <div className="bg-black/20 border border-border/10 rounded-2xl p-5 backdrop-blur-md shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Search className="w-4 h-4 text-primary" />
              Search History
            </div>
            <div className="text-xs text-foreground/50 font-mono">
              {historyLoading
                ? "loading"
                : `${history.length} / ${historyTotal} records`}
            </div>
          </div>

          <div className="mt-3">
            <input
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              placeholder="Search: city or keyword..."
              className="w-full h-10 rounded-xl bg-black/30 border border-border/10 px-3 text-sm text-foreground/80 placeholder:text-foreground/40 outline-none focus:ring-2 focus:ring-primary/30 shadow-sm"
            />
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-border/10 bg-black/25">
            {historyLoading ? (
              <div className="px-4 py-6 text-sm text-foreground/40">
                Loading...
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="px-4 py-6 text-sm text-foreground/40">
                No records.
              </div>
            ) : (
              <>
                <div className="hidden grid-cols-[minmax(0,1.5fr)_90px_180px] gap-3 border-b border-border/10 px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-foreground/45 md:grid">
                  <span>Search</span>
                  <span>Results</span>
                  <span>Date</span>
                </div>

                <div className="divide-y divide-border/10">
                  {filteredHistory.map((h: SearchHistoryItem) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => loadHistoryResults(h.id)}
                      aria-pressed={selectedHistoryId === h.id}
                      className={cn(
                        "grid w-full gap-2 px-4 py-4 text-left transition-all md:grid-cols-[minmax(0,1.5fr)_90px_180px] md:items-center md:gap-3",
                        selectedHistoryId === h.id
                          ? "bg-primary/8 ring-1 ring-inset ring-primary/25"
                          : "hover:bg-white/5",
                      )}
                      title="Opens from cache, no credits are charged."
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-black uppercase tracking-[0.18em] text-foreground/40 md:hidden">
                          Search
                        </div>
                        <div className="truncate text-sm font-black text-foreground">
                          {h.keyword}
                        </div>
                        <div className="mt-1 truncate text-sm text-foreground/60">
                          {h.city}
                        </div>
                      </div>
                      <div className="text-sm font-mono text-foreground/75">
                        {typeof h.resultCount === "number"
                          ? `${h.resultCount}`
                          : "—"}
                      </div>
                      <div className="text-sm text-foreground/55">
                        {h.createdAt
                          ? new Date(h.createdAt).toLocaleString("en-US")
                          : "-"}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {historyHasMore ? (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={handleLoadMoreHistory}
                disabled={historyLoadingMore}
                className="rounded-xl border border-border/10 bg-white/5 px-4 py-2 text-xs font-bold text-foreground transition-all hover:bg-white/10 disabled:opacity-60"
              >
                {historyLoadingMore
                  ? "Loading..."
                  : "Load more history"}
              </button>
            </div>
          ) : null}
        </div>

        {/* Right: Heatmap + Results from selected history */}
        <div className="space-y-6">
          <div className="bg-black/20 border border-border/10 rounded-2xl p-5 backdrop-blur-md shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-foreground">
                Business Heatmap
              </div>
              <div className="text-xs text-foreground/50 font-mono">
                {selectedQuery
                  ? `${selectedQuery.keyword} • ${selectedQuery.city}`
                  : "—"}
              </div>
            </div>

            {historyResultsError ? (
              <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {historyResultsError}
              </div>
            ) : null}

            <div className="mt-4">
              {historyResultsBodyState === "loading" ? (
                <div className="h-[420px] rounded-2xl border border-border/10 bg-black/30 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-foreground/60" />
                </div>
              ) : historyResultsBodyState === "error" ? (
                <div className="h-[420px] rounded-2xl border border-red-500/20 bg-red-500/10 flex items-center justify-center text-sm text-red-200 px-4 text-center">
                  {historyResultsError || "Search result could not be loaded."}
                </div>
              ) : historyResultsBodyState === "no_selection" ||
                historyResultsBodyState === "empty" ? (
                <div className="h-[420px] rounded-2xl border border-border/10 bg-black/30 flex items-center justify-center text-sm text-foreground/50">
                  {historyResultsEmptyMessage}
                </div>
              ) : (
                <div className="h-[420px]">
                  <AnalyticsMap results={historyResults} />
                </div>
              )}
            </div>
          </div>

          <div className="bg-black/20 border border-border/10 rounded-2xl backdrop-blur-md shadow-sm overflow-hidden">
            <div className="p-4 bg-white/5 flex items-center justify-between gap-3 border-b border-border/5">
              <div className="text-sm font-bold text-foreground">
                Search Snapshot Results
              </div>
              <div className="text-xs text-foreground/50 font-mono">
                {historyResultsCountLabel}
              </div>
            </div>

            <div className="max-h-[60vh] overflow-y-auto divide-y divide-white/5">
              {historyResultsBodyState === "loading" ? (
                <LeadSkeletonList count={4} />
              ) : historyResultsBodyState === "error" ? (
                <div className="p-6 text-sm text-red-200">
                  {historyResultsError || "Search result could not be loaded."}
                </div>
              ) : historyResultsBodyState === "no_selection" ||
                historyResultsBodyState === "empty" ? (
                <div className="p-6 text-sm text-foreground/40">
                  {historyResultsEmptyMessage}
                </div>
              ) : (
                historyResults.map((p) => (
                  <div
                    key={p.place_id}
                    className={cn(
                      "p-4 hover:bg-white/5 transition-colors",
                      highlightedPlaceIds.includes(p.place_id) &&
                        "bg-emerald-500/20 ring-1 ring-emerald-400/30",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-black text-foreground line-clamp-1">
                          {p.name}
                        </div>
                        <div className="mt-1 text-[11px] text-foreground/40 line-clamp-1">
                          {p.formatted_address || "—"}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-foreground/60">
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-primary" />
                            {resolveVisiblePhone(p) || "No phone"}
                          </span>
{/* Website gizli */}
                        </div>
                        <div className="mt-2 text-xs text-foreground/60">
                          <LeadEmailCell
                            place={p}
                            reducedMotion={reducedWaitMotion}
                          />
                        </div>
                        <div className="mt-2 text-[11px] text-foreground/30 font-mono">
                          {p.scrapeStatus ? `scrape: ${p.scrapeStatus}` : ""}
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        <button
                          onClick={() => handleUnlock(p.place_id)}
                          disabled={
                            busy !== null ||
                            Boolean(p.emailUnlocked) ||
                            Boolean(unlockJobId)
                          }
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all",
                            p.emailUnlocked
                              ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 cursor-default"
                              : "bg-primary text-foreground hover:bg-primary/90 disabled:opacity-60",
                          )}
                          title={p.emailUnlocked ? "Unlocked" : `${unlockCreditCost} credits`}
                        >
                          {p.emailUnlocked
                            ? "Unlocked"
                            : unlockJobPlaceIds.includes(p.place_id)
                              ? "Processing"
                              : unlockJobId
                                ? "Queued"
                                : "Unlock Email"}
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
          <div className="h-4 w-2/5 rounded-lg bg-white/10" />
          <div className="h-3 w-3/5 rounded-lg bg-white/5" />
          <div className="flex items-center gap-3">
            <div className="h-3 w-24 rounded-lg bg-white/5" />
            <div className="h-3 w-32 rounded-lg bg-white/5" />
          </div>
          <div className="h-3 w-28 rounded-lg bg-foreground/8" />
        </div>
        <div className="shrink-0">
          <div className="h-7 w-16 rounded-lg bg-white/10" />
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

function LeadEmailCell({
  place,
  reducedMotion = false,
}: {
  place: PlaceResult;
  reducedMotion?: boolean;
}) {
  if (!place.emailUnlocked) {
    if (place.maskedEmails && place.maskedEmails.length > 0) {
      return (
        <span className="text-foreground/60 blur-[1px]">
          {place.maskedEmails[0]}
        </span>
      );
    }
    return <span className="text-foreground/40 italic">locked</span>;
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
        label="Scanning..."
        detail="Scanning contact pages"
        reducedMotion={reducedMotion}
        className="border-primary/30 bg-primary/10 text-primary"
      />
    );
  }
  if (state === "queued")
    return <span className="text-foreground/50">Queued / In Line</span>;
  if (state === "failed")
    return (
      <span className="text-amber-300" title={place.scrapeFailureCode || ""}>
        {resolveFailureLabel(place.scrapeFailureCode)}
      </span>
    );
  if (state === "skipped")
    return (
      <span
        className="text-foreground/45"
        title={place.scrapeFailureCode || ""}
      >
        {resolveFailureLabel(place.scrapeFailureCode)}
      </span>
    );
  return <span className="text-foreground/40">Not found</span>;
}

