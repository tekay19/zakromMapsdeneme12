"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Building2,
  BarChart2,
  CheckCircle2,
  Check,
  Hexagon,
  RefreshCw,
  DownloadCloud,
  FileText,
  FileJson,
  FileSpreadsheet,
  Maximize2,
  Users,
  Phone,
  Mail,
  MapPin,
  Star,
  AlertTriangle,
  Loader2,
  Search as SearchIcon,
  Download,
  Filter,
  X,
  XCircle,
  Zap,
  Coins,
} from "lucide-react";

import { PlaceDetailModal } from "@/components/PlaceDetailModal";
import {
  SearchForm,
  type SearchFormSearchOptions,
} from "@/components/SearchForm";
import {
  useDashboardData,
  type DashboardCreditSummary,
} from "@/components/dashboard/DashboardDataProvider";
import { EnrichmentWaitBadge } from "@/components/dashboard/EnrichmentWaitBadge";
import type { PlaceResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  PLANS,
  type SubscriptionTier,
  resolveSubscriptionTier,
} from "@/lib/plans";
import {
  getSearchCreditCost,
  getSearchPageCreditCost,
  getStructuredExportCreditCost,
  getUnlockContactCreditCost,
  getVisualExportCreditCost,
} from "@/lib/constants/pricing";

import { resolveUnlockedEmptyEmailState } from "@/app/dashboard/email-cell-state";
import { resolveFailureLabel } from "@/lib/ui/failure-labels";
import { DASHBOARD_PANEL_SYNC_EVENT } from "@/lib/panel-sync";
import {
  DashboardApiError,
  dashboardEnrichedRequest,
  dashboardSearchRequest,
  dashboardSearchHistoryResultsRequest,
  dashboardStartExportRequest,
  dashboardStartVisualExportRequest,
  dashboardWideSearchRequest,
  dashboardUnlockRequest,
} from "@/app/dashboard/dashboard-api";
import {
  clearUnlockJobSession,
  resolveInitialUnlockJobState,
  saveUnlockJobSession,
} from "@/app/dashboard/unlock-job-session";
import {
  estimateUnlockEtaSec,
  resolveUnlockPercent,
  resolveUnlockPhase,
  secondsSinceLastProgress,
} from "@/app/dashboard/unlock-progress-ui";
import {
  mergePlaces,
  mergePlacesWithChangedIds,
  resolveVisiblePhone,
} from "@/app/dashboard/place-utils";
import { useEnrichmentSSE } from "@/app/dashboard/use-enrichment-sse";
import { useNowTick } from "@/hooks/use-now-tick";

type ExportFormat = "csv" | "xlsx" | "json";
type VisualExportFormat = "png" | "pdf";
type CreditSummary = DashboardCreditSummary;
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
type WideSearchProgress = {
  kind: "wide_search";
  districtsTotal: number;
  districtsDone: number;
  queriesDone: number;
  uniqueCount: number;
  consumedCredits: number;
  creditCap: number;
  targetUnique: number;
  startedAtMs: number;
  updatedAtMs: number;
  stopReason?: "target" | "credit_cap" | "exhausted" | "error";
};
type SearchContext = {
  city: string;
  keyword: string;
  useMapScraper?: boolean;
  geoContext?: SearchFormSearchOptions["geoContext"];
  source?: "default" | "explore";
};
type SearchJobContext = {
  appendResults: boolean;
  source: "default" | "explore";
};
const UNLOCK_POLL_BASE_TIMEOUT_MS = 5 * 60 * 1000;
const UNLOCK_POLL_MAX_TIMEOUT_MS = 30 * 60 * 1000;
const UNLOCK_POLL_PER_TARGET_MS = 20 * 1000;
const SEARCH_JOB_POLL_MS = Math.max(
  1500,
  Number(process.env.NEXT_PUBLIC_SEARCH_JOB_POLL_MS || 2500),
);
const SEARCH_JOB_POLL_HIDDEN_MS = Math.max(
  SEARCH_JOB_POLL_MS,
  Number(process.env.NEXT_PUBLIC_SEARCH_JOB_POLL_HIDDEN_MS || 8000),
);
const UNLOCK_PROGRESS_TICK_MS = Math.max(
  500,
  Number(process.env.NEXT_PUBLIC_UNLOCK_PROGRESS_TICK_MS || 1000),
);
const DASHBOARD_SEARCH_SOURCE_DEFAULT =
  process.env.NEXT_PUBLIC_SEARCH_SOURCE_DEFAULT === "explore"
    ? "explore"
    : "default";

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

function hasUnlockProgressCoreChange(
  prev: UnlockJobProgress | null | undefined,
  next: UnlockJobProgress | null | undefined,
): boolean {
  if (!next) return false;
  if (!prev) return true;
  return (
    prev.totalTargets !== next.totalTargets ||
    prev.processed !== next.processed ||
    prev.completed !== next.completed ||
    prev.failed !== next.failed ||
    prev.skipped !== next.skipped ||
    prev.withEmail !== next.withEmail ||
    prev.unlocked !== next.unlocked ||
    prev.cost !== next.cost ||
    prev.startedAtMs !== next.startedAtMs
  );
}

const AnalyticsMap = dynamic(
  () => import("@/components/AnalyticsMap").then((mod) => mod.AnalyticsMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-full w-full rounded-2xl border border-border/10 bg-black/30 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-foreground/60" />
      </div>
    ),
  },
);

export default function DashboardClient() {
  const searchParams = useSearchParams();
  const { getCreditSummary, invalidate } = useDashboardData();
  const initialUnlockSession = useMemo(
    () => resolveInitialUnlockJobState(),
    [],
  );

  const [summary, setSummary] = useState<CreditSummary | null>(null);
  const [refreshing, setRefreshing] = useState(true);

  const tier = resolveSubscriptionTier(
    summary?.subscriptionTier,
  ) as SubscriptionTier;
  const plan = PLANS[tier] || PLANS.FREE;

  const [searching, setSearching] = useState(false);
  const [searchJobId, setSearchJobId] = useState<string | null>(null);
  const [searchMode, setSearchMode] = useState<"standard" | "wide">("standard");
  const [wideSearchProgress, setWideSearchProgress] =
    useState<WideSearchProgress | null>(null);

  const [query, setQuery] = useState<SearchContext | null>(null);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(
    undefined,
  );
  const [loadMoreEffectiveSource, setLoadMoreEffectiveSource] = useState<
    "default" | "explore" | null
  >(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchJobContext, setSearchJobContext] =
    useState<SearchJobContext | null>(null);
  const [loadingHistoryResults, setLoadingHistoryResults] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchInfo, setSearchInfo] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const [filters, setFilters] = useState({
    website: false,
    phone: false,
    rating45: false,
    onlyWithEmail: false,
  });

  const [includeEmails, setIncludeEmails] = useState(false);

  const [exportJobId, setExportJobId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [visualExportJobId, setVisualExportJobId] = useState<string | null>(
    null,
  );
  const [visualExportStatus, setVisualExportStatus] = useState<string | null>(
    null,
  );
  const [visualExportFormat, setVisualExportFormat] =
    useState<VisualExportFormat | null>(null);
  const [unlockJobId, setUnlockJobId] = useState<string | null>(
    initialUnlockSession?.jobId ?? null,
  );
  const [unlockPollingPlaceIds, setUnlockPollingPlaceIds] = useState<string[]>(
    initialUnlockSession?.placeIds ?? [],
  );
  const [unlockProgress, setUnlockProgress] =
    useState<UnlockJobProgress | null>(initialUnlockSession?.progress ?? null);
  const [unlockStartedAt, setUnlockStartedAt] = useState<number | null>(
    initialUnlockSession?.startedAtMs ?? null,
  );
  const [unlockNotice, setUnlockNotice] = useState<UnlockNotice | null>(null);
  const [highlightedPlaceIds, setHighlightedPlaceIds] = useState<string[]>([]);
  const [unlockRefundInfo, setUnlockRefundInfo] = useState<{
    amount: number;
    count: number;
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );
  const unlockProgressRef = useRef<UnlockJobProgress | null>(
    initialUnlockSession?.progress ?? null,
  );
  const resultsSectionRef = useRef<HTMLDivElement | null>(null);
  const restoreAppliedRef = useRef(false);
  const nowMs = useNowTick(Boolean(unlockJobId), UNLOCK_PROGRESS_TICK_MS);

  const scrollToResults = useCallback(() => {
    requestAnimationFrame(() => {
      resultsSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }, []);

  const refreshAll = useCallback(
    async (force: boolean = false) => {
      setRefreshing(true);
      try {
        const s = await getCreditSummary({ force });
        setSummary(s);
      } finally {
        setRefreshing(false);
      }
    },
    [getCreditSummary],
  );

  useEffect(() => {
    refreshAll().catch(() => setRefreshing(false));
  }, [refreshAll]);

  useEffect(() => {
    const handlePanelSync = () => {
      invalidate(["creditSummary", "analyticsSummary"]);
      void refreshAll(true);
    };

    window.addEventListener(DASHBOARD_PANEL_SYNC_EVENT, handlePanelSync);
    return () => {
      window.removeEventListener(DASHBOARD_PANEL_SYNC_EVENT, handlePanelSync);
    };
  }, [invalidate, refreshAll]);

  // Open cached results from Search History
  useEffect(() => {
    const historyId = searchParams.get("historyId");
    if (!historyId) return;

    let cancelled = false;
    (async () => {
      setLoadingHistoryResults(true);
      setError(null);
      try {
        const res = await dashboardSearchHistoryResultsRequest(historyId);
        if (cancelled) return;

        if (res.success && res.results) {
          setSearchMode("standard");
          setWideSearchProgress(null);
          if (res.city && res.keyword) {
            setQuery({
              city: res.city,
              keyword: res.keyword,
              useMapScraper: false,
              source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
            });
          } else {
            setQuery(null);
          }
          setSelectedId(null);
          setResults(res.results.places || []);
          setNextPageToken(res.results.nextPageToken);
        } else if ((res as any).expired) {
          setQuery({
            city: (res as any).city,
            keyword: (res as any).keyword,
            useMapScraper: false,
            source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
          });
          setResults([]);
          setNextPageToken(undefined);
          setError(
            (res as any).message ||
              "Arama cache'i süresi dolmuş. Yeniden arama yapmanız gerekiyor.",
          );
        } else {
          setError("Arama geçmişi yüklenemedi.");
        }
      } catch (error: unknown) {
        if (!cancelled)
          setError(
            error instanceof Error
              ? error.message
              : "Arama geçmişi yüklenemedi.",
          );
      } finally {
        if (!cancelled) setLoadingHistoryResults(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const filtered = useMemo(() => {
    return (results || []).filter((p) => {
      if (filters.website && !p.website) return false;
      if (
        filters.phone &&
        !p.formatted_phone_number &&
        (!p.phones || p.phones.length === 0)
      )
        return false;
      if (filters.rating45 && (p.rating ?? 0) < 4.5) return false;
      const effectiveEmailCount =
        typeof p.emailCount === "number"
          ? p.emailCount
          : Array.isArray(p.emails)
            ? p.emails.length
            : 0;
      if (filters.onlyWithEmail && effectiveEmailCount <= 0) return false;
      return true;
    });
  }, [results, filters]);

  const selectedPlace = useMemo(() => {
    const all = filtered.length ? filtered : results;
    return all.find((p) => p.place_id === selectedId) || null;
  }, [filtered, results, selectedId]);
  const reduceRowMotion = Boolean(unlockJobId);
  const highlightedPlaceSet = useMemo(
    () => new Set(highlightedPlaceIds),
    [highlightedPlaceIds],
  );
  const animateRows = !reduceRowMotion && filtered.length <= 24;
  const rowReducedMotion = reduceRowMotion || filtered.length > 30;

  const creditProgress = useMemo(() => {
    const credits = summary?.currentCredits ?? 0;
    const denom = Math.max(1, plan.credits);
    return Math.max(0, Math.min(1, credits / denom));
  }, [summary?.currentCredits, plan.credits]);
  const currentCredits = summary?.currentCredits ?? 0;
  const minimumSearchCredits = getSearchCreditCost();
  const minimumPageLoadCredits = getSearchPageCreditCost();
  const searchBlockedForCredits = currentCredits < minimumSearchCredits;
  const loadMoreBlockedForCredits = currentCredits < minimumPageLoadCredits;
  const searchBlockedMessage = searchBlockedForCredits
    ? `Arama yapmak icin en az ${minimumSearchCredits} kredi gerekli.`
    : undefined;

  const report = useMemo(() => {
    const total = results.length;
    const visible = filtered.length;
    let emailFoundBusinesses = 0;
    let emailUnlockedBusinesses = 0;

    for (const p of results) {
      const c =
        typeof p.emailCount === "number"
          ? p.emailCount
          : Array.isArray(p.emails)
            ? p.emails.length
            : 0;
      if (c > 0) emailFoundBusinesses++;
      if (p.emailUnlocked) emailUnlockedBusinesses++;
    }
    return {
      total,
      visible,
      emailFoundBusinesses,
      emailUnlockedBusinesses,
      pageLoadCostPreview: getSearchPageCreditCost(),
    };
  }, [results, filtered]);

  const exportCostPreview = useMemo(() => {
    const locked = filtered.filter((p) => !p.emailUnlocked).length;
    const baseExportCost = getStructuredExportCreditCost(filtered.length);
    return (
      baseExportCost + (includeEmails ? getUnlockContactCreditCost(locked) : 0)
    );
  }, [includeEmails, filtered]);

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

  const mergeEnrichedUpdatesIntoResults = useCallback(
    (updates: Partial<PlaceResult>[]) => {
      if (!updates.length) return;
      setResults((current) => {
        const next = mergePlacesWithChangedIds(current, updates);
        if (next.changedIds.length > 0) {
          markPlaceIdsHighlighted(next.changedIds);
        }
        return next.merged;
      });
    },
    [markPlaceIdsHighlighted],
  );

  const commitUnlockProgress = useCallback(
    (
      incoming: UnlockJobProgress | null | undefined,
      options?: { persist?: boolean; force?: boolean },
    ) => {
      if (!incoming) return;
      const force = Boolean(options?.force);
      const previous = unlockProgressRef.current;
      if (!force && !hasUnlockProgressCoreChange(previous, incoming)) {
        return;
      }

      unlockProgressRef.current = incoming;
      setUnlockProgress(incoming);
      if (!unlockStartedAt && incoming.startedAtMs) {
        setUnlockStartedAt(incoming.startedAtMs);
      }

      if (options?.persist === false) return;
      if (!unlockJobId) return;

      const startedAtMs = unlockStartedAt || incoming.startedAtMs || Date.now();
      saveUnlockJobSession({
        jobId: unlockJobId,
        placeIds: unlockPollingPlaceIds,
        startedAtMs,
        source: "dashboard",
        progress: incoming,
      });
    },
    [unlockJobId, unlockPollingPlaceIds, unlockStartedAt],
  );

  useEffect(() => {
    unlockProgressRef.current = unlockProgress;
  }, [unlockProgress]);

  // --- SSE: real-time enrichment updates ---
  const { connected: sseConnected } = useEnrichmentSSE(unlockJobId, {
    onPlaceUpdates: (updates) => {
      mergeEnrichedUpdatesIntoResults(updates as Partial<PlaceResult>[]);
    },
    onProgressUpdate: (progress) => {
      commitUnlockProgress(progress as UnlockJobProgress, { persist: true });
    },
    onComplete: (progress) => {
      commitUnlockProgress(progress as UnlockJobProgress, {
        persist: false,
        force: true,
      });
      clearUnlockJobSession(unlockJobId!);
      setUnlockNotice({
        kind: "success",
        text: `E-posta kazıma tamamlandı. ${progress.withEmail} kayıtta email bulundu.`,
        jobId: unlockJobId,
        updatedAtMs: Date.now(),
      });
      setUnlockJobId(null);
      setUnlockPollingPlaceIds([]);
      unlockProgressRef.current = null;
      setUnlockProgress(null);
      setUnlockStartedAt(null);
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
      void refreshAll(true);
    },
    onRefund: (amount, count) => {
      if (amount > 0) {
        setUnlockRefundInfo({ amount, count });
      }
    },
    onCancelled: (refundAmount, refundedPlaces) => {
      clearUnlockJobSession(unlockJobId!);
      setUnlockNotice({
        kind: "info",
        text:
          refundAmount > 0
            ? `İşlem iptal edildi. ${refundedPlaces} site için ${refundAmount} kredi iade edildi.`
            : "İşlem iptal edildi.",
        jobId: unlockJobId,
        updatedAtMs: Date.now(),
      });
      setUnlockJobId(null);
      setUnlockPollingPlaceIds([]);
      unlockProgressRef.current = null;
      setUnlockProgress(null);
      setUnlockStartedAt(null);
      setCancelling(false);
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
      void refreshAll(true);
    },
  });

  const handleCancelUnlock = useCallback(async () => {
    if (!unlockJobId || cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/jobs/${unlockJobId}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!data.ok) {
        setCancelling(false);
        setUnlockNotice({
          kind: "error",
          text: data.error || "İptal edilemedi.",
          jobId: unlockJobId,
          updatedAtMs: Date.now(),
        });
      }
      // SSE onCancelled callback will handle the rest
    } catch {
      setCancelling(false);
      setUnlockNotice({
        kind: "error",
        text: "İptal isteği gönderilemedi.",
        jobId: unlockJobId,
        updatedAtMs: Date.now(),
      });
    }
  }, [unlockJobId, cancelling]);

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
    setUnlockPollingPlaceIds((current) =>
      current.length > 0 ? current : restored.placeIds,
    );
    setUnlockStartedAt((current) => current ?? restored.startedAtMs);
    if (restored.progress) {
      unlockProgressRef.current =
        unlockProgressRef.current || restored.progress;
      setUnlockProgress((current) => current ?? restored.progress);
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
      setUnlockNotice((current) =>
        current?.kind === "success" ? null : current,
      );
    }, 8000);
    return () => clearTimeout(timer);
  }, [unlockNotice]);

  // Export polling
  useEffect(() => {
    if (!exportJobId) return;
    let stop = false;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/exports/${exportJobId}`, {
          cache: "no-store",
        });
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
    if (!visualExportJobId) return;
    let stop = false;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/visual-exports/${visualExportJobId}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (stop) return;
        setVisualExportStatus(data.status);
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
  }, [visualExportJobId]);

  // Search Job Polling
  useEffect(() => {
    if (!searchJobId) return;
    let stop = false;
    const poll = async () => {
      while (!stop) {
        try {
          const res = await fetch(`/api/jobs/${searchJobId}`, {
            cache: "no-store",
          });
          const data = await res.json();
          if (stop) break;
          if (data?.progress?.kind === "wide_search") {
            setWideSearchProgress(data.progress as WideSearchProgress);
          }
          const completedPayload = data?.result;
          if (data.status === "completed" && completedPayload) {
            const completedPlaces = completedPayload.places || [];
            setResults((current) =>
              searchJobContext?.appendResults
                ? mergePlaces(current, completedPlaces)
                : completedPlaces,
            );
            setNextPageToken(completedPayload.nextPageToken);
            const effectiveSource =
              (completedPayload.effectiveSource as
                | "default"
                | "explore"
                | undefined) || searchJobContext?.source;
            if (effectiveSource) {
              setQuery((current) =>
                current ? { ...current, source: effectiveSource } : current,
              );
              if (searchJobContext?.appendResults) {
                setLoadMoreEffectiveSource(effectiveSource);
              }
            }
            setSearching(false);
            setSearchJobId(null);
            setSearchJobContext(null);
            setWideSearchProgress(null);
            setSearchMode("standard");
            invalidate(["creditSummary", "leads", "analyticsSummary"]);
            await refreshAll(true);
            break;
          }
          if (data.status === "completed" && !completedPayload) {
            setSearching(false);
            setSearchJobId(null);
            setSearchJobContext(null);
            setWideSearchProgress(null);
            setSearchMode("standard");
            break;
          }
          if (data.status === "failed") {
            setSearching(false);
            setSearchJobId(null);
            setSearchJobContext(null);
            setError(data.error || "Arama başarısız oldu.");
            setWideSearchProgress((prev) =>
              prev
                ? {
                    ...prev,
                    stopReason: "error",
                    updatedAtMs: Date.now(),
                  }
                : null,
            );
            setSearchMode("standard");
            break;
          }
        } catch {
          // ignore
        }
        const pollDelay =
          typeof document !== "undefined" && document.hidden
            ? SEARCH_JOB_POLL_HIDDEN_MS
            : SEARCH_JOB_POLL_MS;
        await new Promise((r) => setTimeout(r, pollDelay));
      }
    };

    void poll();

    return () => {
      stop = true;
    };
  }, [invalidate, refreshAll, searchJobContext, searchJobId]);

  // Unlock enrichment: SSE-first, polling as fallback when SSE disconnects.
  // SSE handles real-time updates via useEnrichmentSSE hook above.
  // This polling only kicks in for session restoration or SSE fallback.
  useEffect(() => {
    if (!unlockJobId) return;

    const startedAt = unlockStartedAt || Date.now();
    saveUnlockJobSession({
      jobId: unlockJobId,
      placeIds: unlockPollingPlaceIds,
      startedAtMs: startedAt,
      source: "dashboard",
      progress: unlockProgressRef.current || undefined,
    });

    // Fallback poll: check status every 10s in case SSE misses completion.
    // First check runs immediately so returning users don't see a stale 0% bar.
    let stop = false;
    const syncOnce = async (forceWhenConnected: boolean): Promise<boolean> => {
      if (!forceWhenConnected && sseConnected) return false;
      try {
        const res = await fetch(`/api/jobs/${unlockJobId}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (stop) return true;

        if (data?.progress) {
          commitUnlockProgress(data.progress as UnlockJobProgress, {
            persist: true,
          });
        }

        if (data.status === "completed" || data.status === "cancelled") {
          // SSE should have handled this, but fetch enriched data as safety net.
          if (unlockPollingPlaceIds.length > 0) {
            const enriched = await dashboardEnrichedRequest(
              unlockPollingPlaceIds,
            );
            if (!stop) mergeEnrichedUpdatesIntoResults(enriched as any);
          }
          clearUnlockJobSession(unlockJobId);
          if (data.status !== "cancelled") {
            setUnlockNotice({
              kind: "success",
              text: "E-posta kazıma tamamlandı.",
              jobId: unlockJobId,
              updatedAtMs: Date.now(),
            });
          }
          setUnlockJobId(null);
          setUnlockPollingPlaceIds([]);
          unlockProgressRef.current = null;
          setUnlockProgress(null);
          setUnlockStartedAt(null);
          invalidate(["creditSummary", "leads", "analyticsSummary"]);
          await refreshAll(true);
          return true;
        }

        if (data.status === "failed" || data.status === "missing") {
          clearUnlockJobSession(unlockJobId);
          setUnlockNotice({
            kind: "error",
            text: data.error || "E-posta kazıma işlemi tamamlanamadı.",
            jobId: unlockJobId,
            updatedAtMs: Date.now(),
          });
          setUnlockJobId(null);
          setUnlockPollingPlaceIds([]);
          unlockProgressRef.current = null;
          setUnlockProgress(null);
          setUnlockStartedAt(null);
          return true;
        }
      } catch {
        // Ignore network errors here; SSE is still primary channel.
      }
      return false;
    };

    const fallbackPoll = async () => {
      const doneImmediately = await syncOnce(true);
      if (doneImmediately || stop) return;

      while (!stop) {
        await new Promise((r) => setTimeout(r, 10_000));
        if (stop) break;
        const done = await syncOnce(false);
        if (done) break;
      }
    };

    void fallbackPoll();
    return () => {
      stop = true;
    };
  }, [
    commitUnlockProgress,
    invalidate,
    mergeEnrichedUpdatesIntoResults,
    refreshAll,
    sseConnected,
    unlockJobId,
    unlockPollingPlaceIds,
    unlockStartedAt,
  ]);

  const handleSearch = async (
    city: string,
    keyword: string,
    options?: SearchFormSearchOptions,
  ) => {
    if (searchBlockedForCredits) {
      setError(searchBlockedMessage || "Arama yapmak icin yeterli kredi yok.");
      return;
    }
    setError(null);
    setSearchInfo(null);
    const useMapScraper = Boolean(options?.useMapScraper);
    const geoContext = options?.geoContext;
    const wideEnabled =
      process.env.NEXT_PUBLIC_WIDE_DISCOVERY_ENABLED === "true";
    const supportsWide = tier === "PRO" || tier === "BUSINESS";
    const canRunWide =
      wideEnabled &&
      supportsWide &&
      Boolean(geoContext?.countryCode) &&
      Boolean(geoContext?.stateCode);

    setQuery({
      city,
      keyword,
      useMapScraper,
      geoContext,
      source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
    });
    setSelectedId(null);
    setResults([]);
    setNextPageToken(undefined);
    setLoadMoreEffectiveSource(null);
    setSearchJobContext(null);
    setExportJobId(null);
    setExportStatus(null);
    setWideSearchProgress(null);
    setSearching(true);
    scrollToResults();

    try {
      const runStandardSearch = async () => {
        setSearchMode("standard");
        const res = await dashboardSearchRequest({
          city,
          keyword,
          deepSearch: true,
          source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
          geoContext,
          flags: { useMapScraper },
        });
        if (res.ok && res.mode === "job" && res.jobId) {
          setSearchJobContext({
            appendResults: false,
            source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
          });
          setSearchJobId(res.jobId);
        } else if (res.ok && res.mode === "data") {
          setResults(res.data || []);
          setNextPageToken(res.nextPageToken);
          if (res.effectiveSource) {
            setQuery((current) =>
              current
                ? {
                    ...current,
                    source: res.effectiveSource as "default" | "explore",
                  }
                : current,
            );
          }
          setSearching(false);
        }
      };

      if (canRunWide) {
        setSearchMode("wide");
        try {
          const batchRes = await dashboardWideSearchRequest({
            city,
            keyword,
            source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
            flags: { useMapScraper },
            geoContext: {
              countryCode: String(geoContext?.countryCode || "")
                .trim()
                .toUpperCase(),
              stateCode: String(geoContext?.stateCode || "").trim(),
              cityName: geoContext?.cityName,
            },
          });
          if (batchRes.ok && batchRes.mode === "job" && batchRes.jobId) {
            setSearchJobContext({
              appendResults: false,
              source: DASHBOARD_SEARCH_SOURCE_DEFAULT,
            });
            setSearchJobId(batchRes.jobId);
          } else {
            setSearching(false);
          }
        } catch (error: unknown) {
          if (
            error instanceof DashboardApiError &&
            error.code === "WIDE_DISCOVERY_CANARY_BLOCK"
          ) {
            setSearchInfo(
              error.message ||
                "Geniş keşif canary aşamasında. Standart arama çalıştırıldı.",
            );
            await runStandardSearch();
            return;
          }
          throw error;
        }
      } else {
        await runStandardSearch();
      }
    } catch (error: unknown) {
      setSearching(false);
      setSearchMode("standard");
      setWideSearchProgress(null);
      setError(error instanceof Error ? error.message : "Arama başarısız.");
    }
  };

  const handleLoadMore = async () => {
    if (!query?.city || !query?.keyword || !nextPageToken || loadingMore)
      return;
    if (loadMoreBlockedForCredits) {
      setError(
        `Daha fazla sonuc yuklemek icin en az ${minimumPageLoadCredits} kredi gerekli.`,
      );
      return;
    }
    setError(null);
    setLoadingMore(true);
    const requestedSource = query.source || DASHBOARD_SEARCH_SOURCE_DEFAULT;
    try {
      const res = await dashboardSearchRequest({
        city: query.city,
        keyword: query.keyword,
        pageToken: nextPageToken,
        deepSearch: true,
        source: requestedSource,
        geoContext: query.geoContext,
        flags: { useMapScraper: Boolean(query.useMapScraper) },
      });
      if (res.ok && res.mode === "job" && res.jobId) {
        setSearchJobContext({ appendResults: true, source: requestedSource });
        setSearchJobId(res.jobId);
      } else if (res.ok && res.mode === "data") {
        setResults((cur) => mergePlaces(cur, res.data || []));
        setNextPageToken(res.nextPageToken);
        const effectiveSource =
          (res.effectiveSource as "default" | "explore" | undefined) ||
          requestedSource;
        setLoadMoreEffectiveSource(effectiveSource);
        setQuery((current) =>
          current ? { ...current, source: effectiveSource } : current,
        );
      }
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : "Sayfa yüklenemedi.");
    } finally {
      setLoadingMore(false);
    }
  };

  const handleOpenDetail = useCallback((placeId: string) => {
    setSelectedId(placeId);
    setDetailOpen(true);
  }, []);

  const handleUnlock = useCallback(
    async (placeIds: string[]) => {
      const uniquePlaceIds = Array.from(new Set(placeIds.filter(Boolean)));
      if (uniquePlaceIds.length === 0) return;
      setError(null);
      setUnlockNotice(null);
      if (unlockJobId) {
        setUnlockNotice({
          kind: "info",
          text: "Önce devam eden e-posta kazıma işleminin tamamlanmasını bekleyin.",
          jobId: unlockJobId,
          updatedAtMs: Date.now(),
        });
        return;
      }
      try {
        const res = await dashboardUnlockRequest(uniquePlaceIds);
        if (!res.ok) {
          setUnlockNotice({
            kind: "error",
            text: res.error || "Mail kilidi açılamadı.",
            updatedAtMs: Date.now(),
          });
          return;
        }
        setResults((cur) =>
          mergePlaces(
            cur,
            uniquePlaceIds.map((id) => ({ place_id: id, emailUnlocked: true })),
          ),
        );
        markPlaceIdsHighlighted(uniquePlaceIds);
        if (res.jobId && res.enqueued > 0) {
          const startedAtMs = Date.now();
          setUnlockJobId(res.jobId);
          setUnlockPollingPlaceIds(uniquePlaceIds);
          setUnlockStartedAt(startedAtMs);
          unlockProgressRef.current = null;
          setUnlockProgress(null);
          setUnlockNotice({
            kind: "info",
            text: "E-posta kazıma kuyruğa alındı. Sonuçlar geldikçe listede güncellenecek.",
            jobId: res.jobId,
            updatedAtMs: Date.now(),
          });
          saveUnlockJobSession({
            jobId: res.jobId,
            placeIds: uniquePlaceIds,
            startedAtMs,
            source: "dashboard",
          });
          return;
        }
        const enriched = await dashboardEnrichedRequest(uniquePlaceIds);
        mergeEnrichedUpdatesIntoResults(enriched as any);
        clearUnlockJobSession();
        unlockProgressRef.current = null;
        setUnlockNotice({
          kind: "success",
          text: "E-posta kazıma tamamlandı.",
          updatedAtMs: Date.now(),
        });
      } catch (error: unknown) {
        setUnlockNotice({
          kind: "error",
          text:
            error instanceof Error ? error.message : "Mail kilidi açılamadı.",
          updatedAtMs: Date.now(),
        });
      }
    },
    [mergeEnrichedUpdatesIntoResults, markPlaceIdsHighlighted, unlockJobId],
  );

  const handleUnlockSingle = useCallback(
    (placeId: string) => {
      void handleUnlock([placeId]);
    },
    [handleUnlock],
  );

  const handleExport = async (format: ExportFormat) => {
    const ids = filtered.map((p) => p.place_id).filter(Boolean);
    if (!ids.length) return;
    setError(null);
    setVisualExportJobId(null);
    setVisualExportStatus(null);
    setVisualExportFormat(null);
    try {
      const res = await dashboardStartExportRequest({
        placeIds: ids,
        format,
        includeEmails,
      });
      setExportJobId(res.jobId);
      setExportStatus("pending");
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
      await refreshAll(true);
    } catch (error: unknown) {
      setError(
        error instanceof Error ? error.message : "Export başlatılamadı.",
      );
    }
  };

  const handleVisualExport = async (format: VisualExportFormat) => {
    const ids = filtered.map((p) => p.place_id).filter(Boolean);
    if (!ids.length) return;
    setError(null);
    setExportJobId(null);
    setExportStatus(null);
    try {
      const res = await dashboardStartVisualExportRequest({
        placeIds: ids,
        format,
      });
      setVisualExportJobId(res.jobId);
      setVisualExportStatus("pending");
      setVisualExportFormat(format);
      invalidate(["creditSummary", "leads", "analyticsSummary"]);
      await refreshAll(true);
    } catch (error: unknown) {
      setError(
        error instanceof Error ? error.message : "Gorsel export baslatilamadi.",
      );
    }
  };

  const activeExportJobId = visualExportJobId || exportJobId;
  const activeExportStatus = visualExportJobId
    ? visualExportStatus
    : exportStatus;
  const activeExportDownloadHref = visualExportJobId
    ? `/api/visual-exports/${visualExportJobId}?download=true`
    : exportJobId
      ? `/api/exports/${exportJobId}?download=true`
      : null;
  const activeExportLabel = visualExportJobId
    ? `Harita Export ${visualExportFormat ? `(${visualExportFormat.toUpperCase()})` : ""}`.trim()
    : "Veri Export";

  return (
    <div className="space-y-12 pb-24 selection:bg-primary/30 selection:text-primary-foreground">
      {/* Top Header Section */}
      <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-8">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
        >
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-border/10 text-[10px] uppercase tracking-[0.2em] font-black text-primary mb-4 backdrop-blur-md">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
            </span>
            Canli Veri Akisi
          </div>
          <h1 className="text-5xl font-black tracking-tight bg-gradient-to-br from-foreground via-foreground to-foreground/40 bg-clip-text text-transparent drop-shadow-2xl">
            Lead Discovery <span className="text-primary italic">Engine</span>
          </h1>
          <p className="text-lg text-foreground/50 mt-4 font-medium max-w-xl leading-relaxed">
            Yeni nesil yapay zeka destekli lead tarama ve analiz sistemiyle
            isletmenizi büyütün.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col md:flex-row md:items-center gap-6"
        >
          {/* Credit Display */}
          <div className="relative group">
            <div className="absolute -inset-0.5 bg-gradient-to-r from-primary to-accent rounded-[2rem] blur opacity-20 group-hover:opacity-40 transition duration-500" />
            <div className="relative bg-[#0a0a0a]/80 border border-border/10 rounded-[2rem] px-8 py-5 backdrop-blur-sm min-w-[340px] shadow-none">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col">
                  <span className="text-[10px] text-foreground/40 font-black uppercase tracking-widest mb-1.5">
                    Hesap Bakiyesi
                  </span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-black text-foreground italic">
                      {(summary?.currentCredits ?? 0).toLocaleString()}
                    </span>
                    <span className="text-xs text-foreground/30 font-bold">
                      Kredi
                    </span>
                  </div>
                </div>
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-foreground/10 to-foreground/5 flex items-center justify-center border border-border/10">
                  <Hexagon className="w-7 h-7 text-primary" />
                </div>
              </div>

              <div className="mt-5 w-full bg-white/5 rounded-full h-2 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round(creditProgress * 100)}%` }}
                  className={cn(
                    "h-full bg-gradient-to-r from-primary via-indigo-400 to-accent",
                    (summary?.currentCredits ?? 0) < 25
                      ? "from-yellow-400 to-red-500"
                      : "",
                  )}
                />
              </div>

              <div className="mt-4 flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.15em] text-primary/80">
                  {tier} Plan
                </span>
                <Link
                  href="/dashboard/settings"
                  className="text-[10px] font-black uppercase tracking-[0.15em] text-foreground/40 hover:text-foreground transition-colors"
                >
                  Yükselt &rarr;
                </Link>
              </div>
            </div>
          </div>

          <button
            onClick={() => {
              invalidate(["creditSummary", "leads", "analyticsSummary"]);
              void refreshAll(true);
            }}
            disabled={refreshing}
            className="group px-8 py-5 rounded-[2rem] border bg-white/5 border-border/10 text-sm font-black text-foreground/90 hover:bg-white/10 hover:border-border/20 transition-all flex items-center gap-3 backdrop-blur-md"
          >
            <RefreshCw
              className={cn(
                "w-5 h-5 text-primary group-hover:rotate-180 transition-transform duration-700",
                refreshing && "animate-spin",
              )}
            />
            Verileri Güncelle
          </button>
        </motion.div>
      </div>

      {error ? (
        <div className="rounded-[2rem] border border-red-500/20 bg-red-500/10 px-8 py-5 text-sm text-red-100 flex items-center justify-between gap-6 backdrop-blur-sm animate-in fade-in slide-in-from-top-4">
          <div className="flex items-start gap-4">
            <AlertTriangle className="w-6 h-6 mt-0.5 shrink-0 text-red-400" />
            <div>
              <span className="font-black text-red-300 block mb-1 uppercase tracking-widest text-[10px]">
                Sistem Hatası
              </span>
              {error}
            </div>
          </div>
          {error.includes("cache") && query && (
            <button
              onClick={() =>
                handleSearch(query.city, query.keyword, {
                  useMapScraper: Boolean(query.useMapScraper),
                })
              }
              disabled={searchBlockedForCredits}
              className="px-6 py-2.5 bg-red-500 text-foreground rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-red-600 transition-all shadow-xl shadow-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Yeniden Dene
            </button>
          )}
        </div>
      ) : null}

      {searchInfo ? (
        <div className="rounded-[2rem] border border-blue-400/20 bg-blue-500/10 px-8 py-5 text-sm text-blue-100 flex items-center gap-4 backdrop-blur-sm animate-in fade-in slide-in-from-top-4">
          <AlertTriangle className="w-6 h-6 shrink-0 text-blue-300" />
          <div>
            <span className="font-black text-blue-200 block mb-1 uppercase tracking-widest text-[10px]">
              Bilgilendirme
            </span>
            {searchInfo}
          </div>
        </div>
      ) : null}

      {unlockJobId ? (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-[2rem] border border-blue-400/20 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-500/10 px-8 py-6 backdrop-blur-sm animate-in fade-in slide-in-from-top-4 space-y-4"
        >
          {/* Header row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="relative">
                <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                {sseConnected && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-black/50" />
                )}
              </div>
              <span className="font-black uppercase tracking-[0.2em] text-[10px] text-blue-200">
                {unlockPhase === "queued"
                  ? "Kuyrukta"
                  : unlockPhase === "stalled"
                    ? "Derin Tarama"
                    : "E-Posta Kazıma"}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {unlockRefundInfo && (
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/20">
                  <Coins className="w-3 h-3 text-emerald-400" />
                  <span className="text-[10px] font-black text-emerald-300">
                    +{unlockRefundInfo.amount} iade
                  </span>
                </div>
              )}
              <button
                onClick={handleCancelUnlock}
                disabled={cancelling}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl border border-red-400/30 bg-red-500/10 text-[10px] font-black uppercase tracking-[0.15em] text-red-300 hover:bg-red-500/20 hover:border-red-400/50 transition-all disabled:opacity-50"
              >
                {cancelling ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <XCircle className="w-3 h-3" />
                )}
                {cancelling ? "İptal ediliyor" : "İptal"}
              </button>
            </div>
          </div>

          {/* Progress bar */}
          <div className="space-y-2">
            <div className="w-full bg-white/5 rounded-full h-2.5 overflow-hidden">
              <motion.div
                initial={false}
                animate={{ width: `${unlockProgressPercent}%` }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className={cn(
                  "h-full rounded-full transition-colors",
                  unlockPhase === "stalled"
                    ? "bg-gradient-to-r from-amber-400 to-amber-500"
                    : "bg-gradient-to-r from-blue-400 via-indigo-400 to-blue-500 shadow-[0_0_12px_rgba(99,102,241,0.4)]",
                )}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-100/80">
                %{unlockProgressPercent}
              </span>
              {unlockEtaSec !== null && unlockEtaSec > 0 && (
                <span className="text-[11px] font-bold text-blue-100/60">
                  ~
                  {unlockEtaSec >= 60
                    ? `${Math.floor(unlockEtaSec / 60)} dk ${(unlockEtaSec % 60).toString().padStart(2, "0")} sn`
                    : `${unlockEtaSec} sn`}{" "}
                  kaldı
                </span>
              )}
            </div>
          </div>

          {/* Stats row */}
          <div className="flex flex-wrap items-center gap-6 text-[11px]">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/5 border border-border/10 flex items-center justify-center">
                <Zap className="w-3.5 h-3.5 text-blue-300" />
              </div>
              <div>
                <div className="text-blue-100/50 font-bold">İşlenen</div>
                <div className="font-black text-foreground text-sm">
                  {unlockProgress?.processed ?? 0}/
                  {unlockProgress?.totalTargets ?? 0}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/5 border border-border/10 flex items-center justify-center">
                <Mail className="w-3.5 h-3.5 text-emerald-300" />
              </div>
              <div>
                <div className="text-blue-100/50 font-bold">Email Bulunan</div>
                <div className="font-black text-emerald-300 text-sm">
                  {unlockProgress?.withEmail ?? 0}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/5 border border-border/10 flex items-center justify-center">
                <CheckCircle2 className="w-3.5 h-3.5 text-green-300" />
              </div>
              <div>
                <div className="text-blue-100/50 font-bold">Başarılı</div>
                <div className="font-black text-foreground text-sm">
                  {unlockProgress?.completed ?? 0}
                </div>
              </div>
            </div>

            {(unlockProgress?.failed ?? 0) > 0 && (
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-400/20 flex items-center justify-center">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-300" />
                </div>
                <div>
                  <div className="text-red-200/60 font-bold">Başarısız</div>
                  <div className="font-black text-red-300 text-sm">
                    {unlockProgress?.failed ?? 0}
                  </div>
                </div>
              </div>
            )}

            {unlockLastUpdateSec !== null && unlockLastUpdateSec > 5 && (
              <div className="ml-auto text-[10px] text-blue-100/40 font-mono">
                Son güncelleme: {unlockLastUpdateSec} sn önce
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-[10px] text-blue-100/40 pt-1 border-t border-border/5">
            <span>Sayfadan ayrılsanız da işlem arka planda devam eder.</span>
            <span className="font-mono">{unlockJobId?.slice(0, 8)}</span>
          </div>
        </motion.div>
      ) : null}

      {unlockNotice ? (
        <div
          className={cn(
            "rounded-[2rem] px-8 py-4 text-xs flex items-center gap-4 backdrop-blur-sm animate-in fade-in slide-in-from-top-4",
            unlockNotice.kind === "error" &&
              "border border-red-500/20 bg-red-500/10 text-red-100",
            unlockNotice.kind === "success" &&
              "border border-emerald-500/20 bg-emerald-500/10 text-emerald-100",
            unlockNotice.kind === "info" &&
              "border border-blue-400/20 bg-blue-500/10 text-blue-100",
          )}
        >
          {unlockNotice.kind === "error" ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : unlockNotice.kind === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <Mail className="w-4 h-4 shrink-0" />
          )}
          <span className="font-medium">{unlockNotice.text}</span>
          {unlockNotice.jobId ? (
            <span className="font-mono ml-auto opacity-80">
              {unlockNotice.jobId}
            </span>
          ) : null}
          {unlockNotice.kind === "error" ? (
            <button
              onClick={() => setUnlockNotice(null)}
              className={cn(
                "h-7 w-7 rounded-lg border border-red-300/30 text-red-100/80 hover:bg-red-500/20 flex items-center justify-center",
                !unlockNotice.jobId && "ml-auto",
              )}
              aria-label="Kapat"
              title="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Main Search Section */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="p-1 rounded-[3.5rem] bg-gradient-to-br from-foreground/10 via-transparent to-foreground/5 border border-border/5 shadow-2xl relative overflow-hidden"
      >
        <div className="absolute inset-0 bg-[#050505]/40 backdrop-blur-sm -z-10" />
        <div className="p-12">
          <SearchForm
            onSearch={handleSearch}
            isLoading={searching}
            disabled={searchBlockedForCredits}
            disabledMessage={searchBlockedMessage}
            showRecentSearches={false}
          />

          {searchMode === "wide" && wideSearchProgress ? (
            <div className="mt-6 rounded-2xl border border-blue-400/20 bg-blue-500/10 px-5 py-4 text-xs text-blue-100">
              <div className="flex flex-wrap items-center gap-4 font-black uppercase tracking-[0.12em] text-[10px] text-blue-200/90">
                <span>Geniş Keşif</span>
                <span>
                  İlçe {wideSearchProgress.districtsDone}/
                  {wideSearchProgress.districtsTotal}
                </span>
                <span>Sorgu {wideSearchProgress.queriesDone}</span>
                <span>
                  Unique {wideSearchProgress.uniqueCount}/
                  {wideSearchProgress.targetUnique}
                </span>
                <span>
                  Kredi {wideSearchProgress.consumedCredits}/
                  {wideSearchProgress.creditCap}
                </span>
              </div>
              {wideSearchProgress.stopReason ? (
                <div className="mt-2 text-[11px] text-blue-100/80">
                  Durum:{" "}
                  {wideSearchProgress.stopReason === "target"
                    ? "Hedef sonuç sayısına ulaşıldı."
                    : wideSearchProgress.stopReason === "credit_cap"
                      ? "Kredi tavanına ulaşıldı."
                      : wideSearchProgress.stopReason === "exhausted"
                        ? "Planlanan ilçe/sorgu listesi tamamlandı."
                        : "İşlem hata ile sonlandı."}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="mt-8 flex flex-wrap items-center gap-10 text-xs text-foreground/30 border-t border-border/5 pt-8">
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-2.5 rounded-full bg-primary shadow-[0_0_12px_rgba(99,102,241,0.6)]" />
              Aktif Arama:{" "}
              <span className="font-black text-foreground/60 tracking-tight italic">
                {query ? `${query.keyword} in ${query.city}` : "Yok"}
              </span>
            </div>
            {searchJobId && (
              <div className="flex items-center gap-3 px-4 py-1.5 rounded-xl bg-primary/10 border border-primary/20">
                <span className="font-black text-primary uppercase text-[10px] tracking-widest">
                  Job ID:
                </span>
                <span className="font-mono text-foreground/50">
                  {searchJobId}
                </span>
              </div>
            )}
          </div>
        </div>
      </motion.div>

      {/* Results Dashboard - Control Center Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Stats Card */}
        <section className="bg-white/5 border border-border/10 rounded-[2.5rem] p-8 backdrop-blur-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full blur-[60px] -z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-1000" />
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/30 mb-6 flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-primary" /> Rapor Görüntüsü
          </h3>

          <div className="flex items-center justify-between gap-4">
            {[
              {
                label: "Lead",
                value: report.total,
                icon: Users,
                color: "text-primary",
              },
              {
                label: "Mail",
                value: report.emailFoundBusinesses,
                icon: Mail,
                color: "text-accent",
              },
              {
                label: "Açık",
                value: report.emailUnlockedBusinesses,
                icon: CheckCircle2,
                color: "text-emerald-400",
              },
            ].map((stat, i) => (
              <div key={i} className="flex flex-col items-center group/stat">
                <div
                  className={cn(
                    "w-12 h-12 rounded-xl flex items-center justify-center border transition-all duration-500 mb-2",
                    "bg-white/5 border-border/10 group-hover/stat:scale-110 group-hover/stat:border-border/20",
                  )}
                >
                  <stat.icon className={cn("w-5 h-5", stat.color)} />
                </div>
                <div className="text-xl font-black text-foreground italic">
                  {stat.value}
                </div>
                <div className="text-[8px] font-black uppercase tracking-widest text-foreground/35">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-6 border-t border-border/10">
            <div className="flex justify-between items-end mb-2">
              <span className="text-[9px] font-black uppercase text-foreground/35 tracking-widest">
                Verimlilik
              </span>
              <span className="text-xs font-black text-foreground tracking-widest">
                {Math.round((report.visible / report.total) * 100 || 0)}%
              </span>
            </div>
            <div className="w-full bg-white/5 rounded-full h-1 p-0.5">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(report.visible / report.total) * 100}%` }}
                className="h-full bg-primary rounded-full shadow-[0_0_8px_rgba(99,102,241,0.5)]"
              />
            </div>
          </div>
        </section>

        {/* Filters Card */}
        <section className="bg-white/5 border border-border/10 rounded-[2.5rem] p-8 backdrop-blur-sm shadow-2xl">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/30 mb-6 flex items-center gap-2">
            <Filter className="w-4 h-4 text-primary" /> Filtreleme
          </h3>

          <div className="flex flex-wrap gap-2">
            <Toggle
              label="Web"
              on={filters.website}
              onToggle={() =>
                setFilters((f) => ({ ...f, website: !f.website }))
              }
            />
            <Toggle
              label="Tel"
              on={filters.phone}
              onToggle={() => setFilters((f) => ({ ...f, phone: !f.phone }))}
            />
            <Toggle
              label="4.5+"
              on={filters.rating45}
              onToggle={() =>
                setFilters((f) => ({ ...f, rating45: !f.rating45 }))
              }
            />
            <Toggle
              label="Mail"
              on={filters.onlyWithEmail}
              onToggle={() =>
                setFilters((f) => ({ ...f, onlyWithEmail: !f.onlyWithEmail }))
              }
            />
          </div>

          <div className="mt-6">
            <button
              onClick={() => handleUnlock(filtered.map((p) => p.place_id))}
              disabled={
                !plan.features.emailEnrichment ||
                filtered.length === 0 ||
                Boolean(unlockJobId)
              }
              className={cn(
                "w-full py-3 rounded-xl text-[9px] font-black uppercase tracking-[0.2em] transition-all shadow-xl",
                plan.features.emailEnrichment
                  ? "bg-gradient-to-r from-primary via-indigo-600 to-accent text-foreground hover:scale-[1.02] active:scale-95 shadow-primary/20"
                  : "bg-white/5 border border-border/10 text-foreground/35 cursor-not-allowed",
              )}
            >
              Tüm Maillerİ Bul
            </button>
          </div>
        </section>

        {/* Export Card */}
        <section className="bg-gradient-to-br from-indigo-500/10 via-purple-500/5 to-transparent border border-border/10 rounded-[2.5rem] p-8 backdrop-blur-sm shadow-xl relative overflow-hidden">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/30 mb-6 flex items-center gap-2">
            <DownloadCloud className="w-4 h-4 text-primary" /> Verİ Aktarımı
          </h3>

          <div className="space-y-4 mb-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <ActionButton
                label="CSV"
                icon={<FileText className="w-4 h-4" />}
                onClick={() => handleExport("csv")}
                disabled={filtered.length === 0}
              />
              <ActionButton
                label="Excel"
                icon={<FileSpreadsheet className="w-4 h-4" />}
                onClick={() => handleExport("xlsx")}
                disabled={filtered.length === 0}
              />
              <ActionButton
                label="JSON"
                icon={<FileJson className="w-4 h-4" />}
                onClick={() => handleExport("json")}
                disabled={filtered.length === 0}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <ActionButton
                label="PNG"
                icon={<Maximize2 className="w-4 h-4" />}
                onClick={() => handleVisualExport("png")}
                disabled={
                  filtered.length === 0 ||
                  !plan.features.visualExport.formats.includes("png")
                }
              />
              <ActionButton
                label="PDF"
                icon={<FileText className="w-4 h-4" />}
                onClick={() => handleVisualExport("pdf")}
                disabled={
                  filtered.length === 0 ||
                  !plan.features.visualExport.formats.includes("pdf")
                }
              />
            </div>
          </div>

          <label
            className={cn(
              "w-full px-4 py-3 rounded-xl border text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer transition-all",
              includeEmails
                ? "border-primary/40 bg-primary/10 text-foreground"
                : "border-border/10 bg-white/5 text-foreground/30",
              !plan.features.emailEnrichment
                ? "opacity-30 cursor-not-allowed"
                : "",
            )}
          >
            <input
              type="checkbox"
              className="w-3 h-3 accent-primary"
              disabled={!plan.features.emailEnrichment}
              checked={includeEmails}
              onChange={(e) => setIncludeEmails(e.target.checked)}
            />
            Mailleri Dahil Et
          </label>

          <div className="mt-4 space-y-1 text-[10px] font-black uppercase tracking-[0.18em] text-foreground/25">
            <div>
              Liste export: {getStructuredExportCreditCost(filtered.length)}{" "}
              kredi
              {includeEmails ? ` | Toplam: ${exportCostPreview} kredi` : ""}
            </div>
            <div>
              Mail unlock: {getUnlockContactCreditCost(1)} kredi / kayit
            </div>
            <div>
              Harita export: PNG {getVisualExportCreditCost("png")} kredi, PDF{" "}
              {getVisualExportCreditCost("pdf")} kredi
            </div>
          </div>

          <AnimatePresence>
            {activeExportJobId && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="absolute inset-0 bg-black/95 backdrop-blur-xl flex items-center justify-center p-6"
              >
                <div className="flex items-center justify-between gap-4 w-full p-4 rounded-2xl bg-white/5 border border-border/10">
                  <div className="min-w-0">
                    <div className="text-[8px] font-black uppercase text-foreground/40 tracking-widest mb-1">
                      {activeExportLabel} - Durum:{" "}
                      <span className="text-primary">{activeExportStatus}</span>
                    </div>
                    <div className="text-[9px] font-mono text-foreground/30 truncate italic">
                      {activeExportJobId}
                    </div>
                  </div>
                  {activeExportStatus === "completed" &&
                  activeExportDownloadHref ? (
                    <motion.a
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                      href={activeExportDownloadHref}
                      className="h-10 w-10 rounded-xl bg-primary flex items-center justify-center text-primary-foreground shadow-xl shadow-primary/30"
                      target="_blank"
                      download
                    >
                      <Download className="w-4 h-4" />
                    </motion.a>
                  ) : null}
                  {activeExportStatus !== "completed" && (
                    <RefreshCw className="w-4 h-4 text-primary animate-spin" />
                  )}
                  <button
                    onClick={() => {
                      setExportJobId(null);
                      setExportStatus(null);
                      setVisualExportJobId(null);
                      setVisualExportStatus(null);
                      setVisualExportFormat(null);
                    }}
                    className="text-foreground/20 hover:text-foreground transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>

      {/* Map View - Full Width */}
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-[3.5rem] border border-border/10 overflow-hidden shadow-2xl h-[500px] relative group"
      >
        <div className="absolute inset-0 bg-black/40 group-hover:bg-transparent transition-colors duration-1000 -z-10" />
        <AnalyticsMap results={filtered} />
        <div className="absolute bottom-10 left-10 right-10 pointer-events-none">
          <div className="inline-flex items-center gap-4 px-8 py-4 rounded-full bg-black/60 backdrop-blur-sm border border-border/10 text-xs font-black uppercase tracking-[0.2em] text-foreground/80 shadow-2xl">
            <MapPin className="w-5 h-5 text-primary" /> {filtered.length}{" "}
            İşletme Tespit Edildi
          </div>
        </div>
      </motion.div>

      {/* Results Table - Full Page Width */}
      <div ref={resultsSectionRef} className="relative group/table">
        <div className="absolute -inset-1.5 bg-gradient-to-br from-foreground/15 to-transparent rounded-[4.5rem] blur opacity-5 group-hover/table:opacity-10 transition duration-1000" />
        <div className="relative bg-[#050505]/60 border border-border/10 rounded-[4rem] backdrop-blur-sm overflow-hidden shadow-2xl">
          <div className="p-12 border-b border-border/10 flex flex-col md:flex-row md:items-center justify-between gap-8 bg-white/[0.02]">
            <div>
              <h3 className="text-3xl font-black text-foreground italic tracking-tighter">
                Kesfedİlen İsletmeler
              </h3>
              <p className="text-base text-foreground/40 font-medium mt-1.5">
                Kritik meta verileriyle zenginlestirilmis veri seti.
              </p>
            </div>
            <div className="flex items-center gap-5">
              <div className="text-[10px] font-black text-foreground/60 bg-white/5 px-6 py-3 rounded-full border border-border/10 tracking-[0.3em] uppercase">
                {filtered.length} Bulunan Lead
              </div>
            </div>
          </div>

          <div
            className="overflow-x-auto selection:bg-primary/50 selection:text-primary-foreground"
            style={{
              contentVisibility: "auto",
              containIntrinsicSize: "1200px",
            }}
          >
            <table className="w-full text-left table-fixed">
              <thead className="text-[10px] font-black uppercase tracking-[0.35em] text-foreground/25 border-b border-border/10 bg-black/50">
                <tr>
                  <th className="px-12 py-8 w-[35%]">Isletme ProFİlİ</th>
                  <th className="px-10 py-8 w-[15%]">Puan / Yorum</th>
                  <th className="px-10 py-8 w-[20%]">İletİşim</th>
                  <th className="px-10 py-8 w-[15%]">Verİ Zengİnlİğİ</th>
                  <th className="px-12 py-8 text-right w-[15%]">Eylem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filtered.map((item, idx) => (
                  <DashboardResultRow
                    key={item.place_id}
                    item={item}
                    idx={idx}
                    animateRows={animateRows}
                    reducedMotion={rowReducedMotion}
                    highlighted={highlightedPlaceSet.has(item.place_id)}
                    unlockActive={Boolean(unlockJobId)}
                    enrichmentEnabled={Boolean(plan.features.emailEnrichment)}
                    onOpenDetail={handleOpenDetail}
                    onUnlock={handleUnlockSingle}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {/* Pagination Controls */}
      <div className="flex flex-col items-center justify-center gap-8 pt-16">
        <button
          onClick={handleLoadMore}
          disabled={loadingMore || !nextPageToken || loadMoreBlockedForCredits}
          className="group relative px-20 py-7 rounded-[3rem] bg-foreground text-background font-black text-sm uppercase tracking-[0.4em] transform hover:scale-105 active:scale-95 transition-all shadow-[0_20px_50px_rgba(255,255,255,0.1)] disabled:opacity-30 disabled:pointer-events-none overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-foreground/40 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
          <span className="relative z-10 flex items-center gap-4">
            {loadingMore ? (
              <RefreshCw className="w-6 h-6 animate-spin" />
            ) : (
              "DAHA FAZLA VERİ YÜKLE"
            )}
          </span>
        </button>

        <div className="text-[11px] font-black uppercase tracking-[0.4em] text-foreground/15 italic">
          {nextPageToken
            ? "DERİN TARAMA VERİLERİYLE DEVAM ET"
            : "BU ARAMA İÇİN TÜM VERİLER KESFEDİLDİ"}
        </div>
        {nextPageToken && loadMoreBlockedForCredits ? (
          <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-4 py-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-100">
            Daha fazla sonuc icin en az {minimumPageLoadCredits} kredi gerekli.
          </div>
        ) : null}
        {loadMoreEffectiveSource && loadMoreEffectiveSource !== "explore" ? (
          <div className="rounded-xl border border-blue-400/20 bg-blue-500/10 px-4 py-2 text-[10px] font-black uppercase tracking-[0.2em] text-blue-100">
            Optimize modunda standart maliyet uygulandı.
          </div>
        ) : null}
      </div>
      <PlaceDetailModal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        place={selectedPlace}
      />
    </div>
  );
}

type DashboardResultRowProps = {
  item: PlaceResult;
  idx: number;
  animateRows: boolean;
  reducedMotion: boolean;
  highlighted: boolean;
  unlockActive: boolean;
  enrichmentEnabled: boolean;
  onOpenDetail: (placeId: string) => void;
  onUnlock: (placeId: string) => void;
};

const DashboardResultRow = memo(function DashboardResultRow({
  item,
  idx,
  animateRows,
  reducedMotion,
  highlighted,
  unlockActive,
  enrichmentEnabled,
  onOpenDetail,
  onUnlock,
}: DashboardResultRowProps) {
  const rowClassName = cn(
    "group/row hover:bg-white/[0.05] transition-all duration-300",
    highlighted && "bg-emerald-500/10 ring-1 ring-emerald-400/30",
  );
  const canUnlock = !item.emailUnlocked && enrichmentEnabled && !unlockActive;

  const rowCells = (
    <>
      <td className="px-12 py-8">
        <div className="flex items-center gap-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-foreground/10 to-transparent border border-border/10 flex items-center justify-center text-primary group-hover/row:scale-110 group-hover/row:border-primary/40 transition-all duration-500 shadow-xl shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-black text-foreground truncate italic tracking-tight group-hover/row:text-primary transition-colors">
              {item.name}
            </div>
            <div className="text-xs text-foreground/30 truncate flex items-center gap-2 mt-1.5 font-medium italic">
              <MapPin className="w-4 h-4 text-primary/60" />{" "}
              {item.formatted_address}
            </div>
          </div>
        </div>
      </td>
      <td className="px-10 py-8">
        <div className="flex items-center gap-2.5">
          <div className="flex text-yellow-500/80">
            {[...Array(5)].map((_, i) => (
              <Star
                key={i}
                className={cn(
                  "w-3.5 h-3.5 fill-current",
                  i >= Math.floor(item.rating || 0) &&
                    "text-foreground/10 fill-none",
                )}
              />
            ))}
          </div>
          <span className="text-base font-black text-foreground italic tracking-tighter ml-1">
            {(item.rating ?? 0).toFixed(1)}
          </span>
          <span className="text-[10px] text-foreground/30 font-bold ml-1 tracking-widest italic">
            ({item.user_ratings_total})
          </span>
        </div>
      </td>
      <td className="px-10 py-8">
        <div className="flex flex-col gap-1.5">
          <div className="text-xs text-foreground/70 font-bold flex items-center gap-2.5">
            <Phone className="w-3.5 h-3.5 text-primary" />{" "}
            {resolveVisiblePhone(item) || (
              <span className="text-foreground/30 italic">Bilgi yok</span>
            )}
          </div>
          {item.website ? (
            <a
              href={item.website}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] text-primary/80 hover:text-primary hover:underline truncate max-w-full font-black uppercase tracking-[0.15em] italic"
            >
              {item.website
                .replace(/^https?:\/\/(www\.)?/, "")
                .replace(/\/$/, "")}
            </a>
          ) : (
            <span className="text-[10px] text-foreground/30 font-bold italic tracking-tight">
              Website yok
            </span>
          )}
        </div>
      </td>
      <td className="px-10 py-8">
        <EmailCell place={item} reducedMotion={reducedMotion} />
      </td>
      <td className="px-12 py-8 text-right">
        <div className="flex items-center justify-end gap-3.5">
          <button
            onClick={() => onOpenDetail(item.place_id)}
            className="h-10 w-10 rounded-xl bg-white/5 border border-border/10 text-foreground/30 hover:text-foreground hover:bg-primary/20 hover:border-primary/50 transition-all flex items-center justify-center group/btn shadow-lg"
          >
            <Maximize2 className="w-4 h-4 group-hover/btn:scale-125 transition-transform" />
          </button>
          <button
            onClick={() => onUnlock(item.place_id)}
            disabled={!canUnlock}
            className={cn(
              "h-10 px-4 rounded-xl text-[9px] font-black uppercase tracking-[0.2em] transition-all",
              item.emailUnlocked
                ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                : "bg-primary text-primary-foreground hover:scale-105 shadow-xl shadow-primary/30",
            )}
          >
            {item.emailUnlocked
              ? "HAZIR"
              : unlockActive
                ? "İŞLENİYOR"
                : "MAİL BUL"}
          </button>
        </div>
      </td>
    </>
  );

  if (!animateRows) {
    return <tr className={rowClassName}>{rowCells}</tr>;
  }

  return (
    <motion.tr
      initial={false}
      animate={{ opacity: 1, x: 0 }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { delay: Math.min(idx * 0.02, 0.3), duration: 0.22 }
      }
      className={rowClassName}
    >
      {rowCells}
    </motion.tr>
  );
});

function Toggle({
  label,
  on,
  onToggle,
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className={cn(
        "px-6 py-5 rounded-2xl border text-[10px] font-black uppercase tracking-[0.25em] transition-all text-left flex items-center justify-between group",
        on
          ? "bg-primary text-primary-foreground border-primary shadow-2xl shadow-primary/30"
          : "bg-white/5 border-border/10 text-foreground/25 hover:bg-white/10",
      )}
    >
      {label}
      <div
        className={cn(
          "w-6 h-6 rounded-xl border-2 flex items-center justify-center transition-all duration-500",
          on ? "border-border bg-foreground text-primary" : "border-border/10",
        )}
      >
        {on && <Check className="w-4 h-4 stroke-[5px]" />}
      </div>
    </button>
  );
}

function ActionButton({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "px-6 py-6 rounded-2xl border text-[10px] font-black uppercase tracking-[0.3em] transition-all flex items-center justify-center gap-4 w-full backdrop-blur-sm group",
        disabled
          ? "bg-white/5 border-border/10 text-foreground/35 cursor-not-allowed"
          : "bg-white/10 text-foreground hover:bg-primary/20 hover:border-primary/50 shadow-2xl",
      )}
    >
      <span className="text-primary group-hover:scale-125 transition-transform duration-500">
        {icon}
      </span>{" "}
      {label}
    </button>
  );
}

function EmailCell({
  place,
  reducedMotion = false,
}: {
  place: PlaceResult;
  reducedMotion?: boolean;
}) {
  if (place.emailUnlocked) {
    const emails = place.emails || [];
    if (emails.length === 0) {
      const state = resolveUnlockedEmptyEmailState(place.scrapeStatus);
      if (state === "queued")
        return (
          <span className="text-foreground/55 font-bold italic text-xs tracking-tight">
            Sirada / Kuyrukta
          </span>
        );
      if (state === "no_record")
        return (
          <span className="text-foreground/45 font-bold italic text-xs tracking-tight">
            Email Bulunamadi
          </span>
        );
      if (state === "failed")
        return (
          <span
            className="text-amber-300 font-bold italic text-xs tracking-tight"
            title={place.scrapeFailureCode || ""}
          >
            {resolveFailureLabel(place.scrapeFailureCode)}
          </span>
        );
      if (state === "skipped")
        return (
          <span
            className="text-foreground/50 font-bold italic text-xs tracking-tight"
            title={place.scrapeFailureCode || ""}
          >
            {resolveFailureLabel(place.scrapeFailureCode)}
          </span>
        );
      return (
        <EnrichmentWaitBadge
          compact
          label="Isleniyor..."
          detail="Iletisim sayfalari taraniyor"
          reducedMotion={reducedMotion}
        />
      );
    }
    return (
      <div className="flex flex-col gap-1.5">
        {emails.slice(0, 2).map((e, i) => (
          <div
            key={i}
            className="text-xs text-foreground font-black truncate max-w-[180px] italic tracking-tight"
          >
            {e}
          </div>
        ))}
      </div>
    );
  }
  const count =
    typeof place.emailCount === "number"
      ? place.emailCount
      : Array.isArray(place.emails)
        ? place.emails.length
        : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="px-3 py-1.5 rounded-lg bg-white/5 border border-border/10 text-[10px] font-black text-foreground/30 uppercase tracking-[0.2em] italic">
        {count > 0 ? `${count} ADET` : "MEVCUT"}
      </div>
      <span className="text-foreground/10 select-none tracking-tighter italic">
        •••••••••••••
      </span>
    </div>
  );
}
