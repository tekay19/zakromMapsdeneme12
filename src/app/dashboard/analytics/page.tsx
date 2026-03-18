"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BarChart3, Loader2, Search, TriangleAlert } from "lucide-react";

import { AnalyticsSlot } from "@/components/AnalyticsSlot";
import { UsageView } from "@/components/UsageView";
import { useDashboardData } from "@/components/dashboard/DashboardDataProvider";
import { resolveSubscriptionTier, type SubscriptionTier } from "@/lib/plans";
import type { PlaceResult } from "@/lib/types";
import type {
  DashboardAnalyticsSummary as AnalyticsSummary,
  DashboardSearchReportHistoryItem as SearchReportHistoryItem,
} from "@/lib/dashboard/types";

const HISTORY_PAGE_SIZE = 12;
const CORE_LOAD_TIMEOUT_MS = Math.max(2000, Number(process.env.NEXT_PUBLIC_ANALYTICS_CORE_TIMEOUT_MS || 12000));
const HISTORY_LOAD_TIMEOUT_MS = Math.max(2000, Number(process.env.NEXT_PUBLIC_ANALYTICS_HISTORY_TIMEOUT_MS || 10000));

class TimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TimeoutError";
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new TimeoutError(`${label} zaman asimina ugradi.`)), timeoutMs);
    }),
  ]);
}

function toUiError(error: unknown, fallback: string) {
  if (error instanceof TimeoutError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function statusLabel(status: SearchReportHistoryItem["status"]) {
  if (status === "READY") return "Hazir";
  if (status === "SOURCE_EXPIRED") return "Kaynak suresi doldu";
  return "Basarisiz";
}

function statusClass(status: SearchReportHistoryItem["status"]) {
  if (status === "READY") return "border-emerald-500/20 bg-emerald-500/10 text-emerald-300";
  if (status === "SOURCE_EXPIRED") return "border-amber-500/20 bg-amber-500/10 text-amber-200";
  return "border-red-500/20 bg-red-500/10 text-red-200";
}

function MetricCard(props: { label: string; value: string; hint?: string; accent?: string }) {
  return (
    <div className="rounded-2xl border border-border/10 bg-white/5 p-4">
      <p className="text-xs uppercase tracking-wider text-foreground/40">{props.label}</p>
      <p className={`mt-2 text-2xl font-black ${props.accent || "text-foreground"}`}>{props.value}</p>
      {props.hint ? <p className="mt-1 text-[11px] text-foreground/40">{props.hint}</p> : null}
    </div>
  );
}

export default function AnalyticsPage() {
  const {
    getCreditSummary,
    getLeads,
    getAnalyticsSummary: getAnalyticsSummaryCached,
    getSearchReportHistory: getSearchReportHistoryCached,
  } = useDashboardData();

  const [tier, setTier] = useState<SubscriptionTier>("FREE");
  const [leads, setLeads] = useState<PlaceResult[]>([]);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [summarySchemaReady, setSummarySchemaReady] = useState(true);
  const [summarySchemaWarning, setSummarySchemaWarning] = useState<string | null>(null);
  const [coreLoading, setCoreLoading] = useState(true);
  const [coreError, setCoreError] = useState<string | null>(null);
  const [runtimeWarning, setRuntimeWarning] = useState<string | null>(null);

  const [history, setHistory] = useState<SearchReportHistoryItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historySchemaReady, setHistorySchemaReady] = useState(true);
  const [historySchemaWarning, setHistorySchemaWarning] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyQueryInput, setHistoryQueryInput] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setCoreLoading(true);
      setCoreError(null);
      setRuntimeWarning(null);

      const [creditResult, leadsResult, analyticsResult] = await Promise.allSettled([
        withTimeout(getCreditSummary(), CORE_LOAD_TIMEOUT_MS, "Kredi ozeti"),
        withTimeout(getLeads({ limit: 150 }), CORE_LOAD_TIMEOUT_MS, "Lead seti"),
        withTimeout(getAnalyticsSummaryCached(), CORE_LOAD_TIMEOUT_MS, "Analitik ozeti"),
      ]);

      if (cancelled) return;

      const warnings: string[] = [];

      if (creditResult.status === "fulfilled" && creditResult.value?.subscriptionTier) {
        setTier(resolveSubscriptionTier(creditResult.value.subscriptionTier));
      } else if (creditResult.status === "rejected") {
        warnings.push(toUiError(creditResult.reason, "Kredi ozeti yuklenemedi."));
      }

      if (leadsResult.status === "fulfilled") {
        setLeads(Array.isArray(leadsResult.value) ? leadsResult.value : []);
      } else {
        setLeads([]);
        warnings.push(toUiError(leadsResult.reason, "Lead seti yuklenemedi."));
      }

      if (analyticsResult.status === "fulfilled") {
        setSummary(analyticsResult.value);
        setSummarySchemaReady(analyticsResult.value.schemaReady);
        setSummarySchemaWarning(analyticsResult.value.schemaWarning || null);
      } else {
        setSummary(null);
        setCoreError(toUiError(analyticsResult.reason, "Analitik ozeti gecici olarak yuklenemedi."));
      }

      setRuntimeWarning(warnings.length > 0 ? warnings.join(" ") : null);
      setCoreLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [getAnalyticsSummaryCached, getCreditSummary, getLeads]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setHistoryLoading(true);
      setHistoryError(null);

      try {
        const result = await withTimeout(
          getSearchReportHistoryCached({ limit: HISTORY_PAGE_SIZE, offset: 0, query: historyQuery }),
          HISTORY_LOAD_TIMEOUT_MS,
          "Rapor gecmisi"
        );

        if (cancelled) return;
        setHistory(result.items);
        setHistoryTotal(result.total);
        setHistoryHasMore(result.hasMore);
        setHistoryOffset(result.nextOffset || 0);
        setHistorySchemaReady(result.schemaReady);
        setHistorySchemaWarning(result.schemaWarning || null);
      } catch (error) {
        if (cancelled) return;
        setHistory([]);
        setHistoryTotal(0);
        setHistoryHasMore(false);
        setHistoryOffset(0);
        setHistoryError(toUiError(error, "Rapor gecmisi yuklenemedi."));
      } finally {
        if (!cancelled) {
          setHistoryLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [getSearchReportHistoryCached, historyQuery]);

  const handleLoadMore = async () => {
    if (!historyHasMore || historyLoadingMore) return;
    setHistoryLoadingMore(true);
    setHistoryError(null);

    try {
      const result = await withTimeout(
        getSearchReportHistoryCached({ limit: HISTORY_PAGE_SIZE, offset: historyOffset, query: historyQuery }),
        HISTORY_LOAD_TIMEOUT_MS,
        "Rapor gecmisi"
      );
      setHistory((current) => [...current, ...result.items]);
      setHistoryHasMore(result.hasMore);
      setHistoryOffset(result.nextOffset || historyOffset);
      setHistoryTotal(result.total);
      setHistorySchemaReady(result.schemaReady);
      setHistorySchemaWarning(result.schemaWarning || null);
    } catch (error) {
      setHistoryError(toUiError(error, "Rapor gecmisi genisletilemedi."));
    } finally {
      setHistoryLoadingMore(false);
    }
  };

  const schemaReady = summarySchemaReady && historySchemaReady;
  const schemaWarning = summarySchemaWarning || historySchemaWarning;

  if (coreLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h1 className="flex items-center gap-2 bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-3xl font-bold text-transparent">
          <BarChart3 className="h-7 w-7 text-primary" />
          Analizler
        </h1>
        <p className="mt-1 text-muted-foreground">Kullanici analizi ve arama bazli rapor gecmisi.</p>
      </div>

      <UsageView tier={tier} />

      {!schemaReady ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          {schemaWarning || "Rapor gecmisi gecici olarak devre disi; migration bekleniyor."}
        </div>
      ) : null}

      {runtimeWarning ? (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-blue-100">
          {runtimeWarning}
        </div>
      ) : null}

      {coreError ? (
        <div className="rounded-2xl border border-red-500/25 bg-red-500/10 p-5 text-sm text-red-100">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <div className="font-semibold">Analitik ozeti su anda hazir degil.</div>
              <div className="mt-1 text-red-100/80">{coreError}</div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Toplam Arama" value={String(summary?.totalSearches ?? "--")} />
            <MetricCard
              label="Hazir Rapor"
              value={
                typeof summary?.readyReports === "number" && typeof summary?.totalReports === "number"
                  ? `${summary.readyReports} / ${summary.totalReports}`
                  : "--"
              }
              accent="text-emerald-300"
            />
            <MetricCard
              label="Ort. Firsat Puani"
              value={typeof summary?.averageOpportunityScore === "number" ? String(summary.averageOpportunityScore) : "--"}
              accent="text-primary"
            />
            <MetricCard
              label="Son Rapor"
              value={summary?.lastReportAt ? new Date(summary.lastReportAt).toLocaleString("tr-TR") : "Henuz rapor yok"}
            />
          </section>

          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Scrape Basari"
              value={
                typeof summary?.scrapeMetrics?.successRate === "number"
                  ? `${summary.scrapeMetrics.successRate}%`
                  : "--"
              }
              hint={`completed: ${summary?.scrapeMetrics?.completed ?? "--"} | failed: ${summary?.scrapeMetrics?.failed ?? "--"}`}
              accent="text-emerald-300"
            />
            <MetricCard
              label="Bos Completed"
              value={typeof summary?.scrapeMetrics?.emptyCompleted === "number" ? String(summary.scrapeMetrics.emptyCompleted) : "--"}
              hint="E-posta cikmayan COMPLETED kayit"
              accent="text-amber-200"
            />
            <MetricCard
              label="Skipped"
              value={typeof summary?.scrapeMetrics?.skipped === "number" ? String(summary.scrapeMetrics.skipped) : "--"}
              hint="Website olmayan veya atlanan kayit"
            />
            <MetricCard
              label="Ort. Sure"
              value={
                typeof summary?.scrapeMetrics?.avgDurationMs === "number"
                  ? `${summary.scrapeMetrics.avgDurationMs} ms`
                  : "--"
              }
              hint="Sadece COMPLETED kayitlar"
              accent="text-primary"
            />
          </section>
        </>
      )}

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-foreground">Pazar Gorunumu (Unlocked Inventory)</h2>
        {leads.length > 0 ? (
          <div className="h-[220px] overflow-hidden rounded-2xl border border-border/10 bg-white/5">
            <AnalyticsSlot results={leads} reportId={summary?.lastReadyReportId} />
          </div>
        ) : (
          <div className="rounded-2xl border border-border/10 bg-white/5 p-6 text-sm text-foreground/50">
            Henuz unlocked lead yok. Once kesif yapip email kilidini acin.
          </div>
        )}
      </div>

      <section className="space-y-4 rounded-2xl border border-border/10 bg-white/5 p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-bold text-foreground">Rapor Gecmisi</h2>
          <div className="flex w-full items-center gap-2 md:w-auto">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
              <input
                value={historyQueryInput}
                onChange={(event) => setHistoryQueryInput(event.target.value)}
                placeholder="Sehir veya anahtar kelime ara..."
                className="h-10 w-full rounded-xl border border-border/10 bg-black/30 pl-9 pr-3 text-sm text-foreground/80 outline-none focus:ring-2 focus:ring-primary/30 placeholder:text-foreground/30"
              />
            </div>
            <button
              type="button"
              onClick={() => setHistoryQuery(historyQueryInput.trim())}
              className="h-10 rounded-xl bg-foreground px-4 text-sm font-black text-black transition-all hover:bg-gray-200"
            >
              Filtrele
            </button>
          </div>
        </div>

        <div className="text-xs text-foreground/50">{historyTotal} rapor kaydi</div>

        <div className="overflow-hidden rounded-2xl border border-border/10 bg-black/20">
          {historyLoading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="h-5 w-5 animate-spin text-foreground/60" />
            </div>
          ) : historyError ? (
            <div className="p-8 text-sm text-red-200">{historyError}</div>
          ) : history.length === 0 ? (
            <div className="p-8 text-center text-sm text-foreground/40">
              {historySchemaReady ? "Rapor kaydi bulunamadi." : "Rapor gecmisi veritabani guncellemesi sonrasi aktif olacak."}
            </div>
          ) : (
            <div className="divide-y divide-border/10">
              {history.map((item) => (
                <div key={item.id} className="flex flex-col gap-3 p-4 transition-colors hover:bg-white/5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="line-clamp-1 text-sm font-black text-foreground">{item.keyword}</div>
                    <div className="mt-1 line-clamp-1 text-xs text-foreground/50">{item.city}</div>
                    <div className="mt-1 text-[11px] text-foreground/30">{new Date(item.createdAt).toLocaleString("tr-TR")}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded border px-2 py-1 text-[11px] ${statusClass(item.status)}`}>{statusLabel(item.status)}</span>
                    <span className="text-xs text-foreground/60">
                      Firsat: {typeof item.opportunityScore === "number" ? item.opportunityScore.toFixed(1) : "-"}
                    </span>
                    <Link
                      href={`/dashboard/analytics/report?reportId=${encodeURIComponent(item.id)}`}
                      className="rounded-lg bg-primary px-3 py-1.5 text-xs font-black text-foreground hover:bg-primary/90"
                    >
                      Raporu ac
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {historyHasMore ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={historyLoadingMore}
              className="rounded-xl bg-foreground px-4 py-2 text-xs font-black text-black transition-all hover:bg-gray-200 disabled:opacity-60"
            >
              {historyLoadingMore ? "Yukleniyor..." : "Daha fazla"}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
