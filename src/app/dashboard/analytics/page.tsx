"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useDashboardData } from "@/components/dashboard/DashboardDataProvider";
import { UsageView } from "@/components/UsageView";
import { AnalyticsSlot } from "@/components/AnalyticsSlot";
import { resolveSubscriptionTier, type SubscriptionTier } from "@/lib/plans";
import type { PlaceResult } from "@/lib/types";
import { BarChart3, Loader2, Search } from "lucide-react";
import type {
  DashboardAnalyticsSummary as AnalyticsSummary,
  DashboardSearchReportHistoryItem as SearchReportHistoryItem,
} from "@/lib/dashboard/types";

const HISTORY_PAGE_SIZE = 12;
const CORE_LOAD_TIMEOUT_MS = Math.max(2000, Number(process.env.NEXT_PUBLIC_ANALYTICS_CORE_TIMEOUT_MS || 12000));
const HISTORY_LOAD_TIMEOUT_MS = Math.max(2000, Number(process.env.NEXT_PUBLIC_ANALYTICS_HISTORY_TIMEOUT_MS || 10000));

const EMPTY_ANALYTICS_SUMMARY: AnalyticsSummary = {
  totalSearches: 0,
  totalReports: 0,
  readyReports: 0,
  sourceExpiredReports: 0,
  failedReports: 0,
  averageOpportunityScore: 0,
  lastReportAt: null,
  lastReadyReportId: null,
  schemaReady: true,
  scrapeMetrics: {
    successRate: 0,
    completed: 0,
    failed: 0,
    skipped: 0,
    emptyCompleted: 0,
    avgDurationMs: 0,
  },
};

async function withTimeoutFallback<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), timeoutMs)),
    ]);
  } catch {
    return fallback;
  }
}

function statusLabel(status: SearchReportHistoryItem["status"]) {
  if (status === "READY") return "Hazır";
  if (status === "SOURCE_EXPIRED") return "Kaynak Süresi Doldu";
  return "Başarısız";
}

function statusClass(status: SearchReportHistoryItem["status"]) {
  if (status === "READY") return "text-emerald-300 border-emerald-500/20 bg-emerald-500/10";
  if (status === "SOURCE_EXPIRED") return "text-amber-200 border-amber-500/20 bg-amber-500/10";
  return "text-red-200 border-red-500/20 bg-red-500/10";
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
  const [runtimeWarning, setRuntimeWarning] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      withTimeoutFallback(getCreditSummary(), CORE_LOAD_TIMEOUT_MS, null as Awaited<ReturnType<typeof getCreditSummary>> | null),
      withTimeoutFallback(getLeads({ limit: 150 }), CORE_LOAD_TIMEOUT_MS, [] as PlaceResult[]),
      withTimeoutFallback(getAnalyticsSummaryCached(), CORE_LOAD_TIMEOUT_MS, EMPTY_ANALYTICS_SUMMARY),
    ])
      .then(([creditSummary, leadItems, analyticsSummary]) => {
        if (cancelled) return;
        if (creditSummary?.subscriptionTier) {
          setTier(resolveSubscriptionTier(creditSummary.subscriptionTier));
        }
        setLeads(Array.isArray(leadItems) ? leadItems : []);
        setSummary(analyticsSummary || EMPTY_ANALYTICS_SUMMARY);
        setSummarySchemaReady((analyticsSummary || EMPTY_ANALYTICS_SUMMARY).schemaReady);
        setSummarySchemaWarning((analyticsSummary || EMPTY_ANALYTICS_SUMMARY).schemaWarning || null);
        if (!creditSummary) {
          setRuntimeWarning("Analiz verileri kısmi yüklendi (zaman aşımı). Sayfayı yenileyip tekrar deneyin.");
        } else {
          setRuntimeWarning(null);
        }
      })
      .finally(() => {
        if (!cancelled) setCoreLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getAnalyticsSummaryCached, getCreditSummary, getLeads]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    withTimeoutFallback(
      getSearchReportHistoryCached({ limit: HISTORY_PAGE_SIZE, offset: 0, query: historyQuery }),
      HISTORY_LOAD_TIMEOUT_MS,
      {
        items: [],
        total: 0,
        hasMore: false,
        nextOffset: null,
        schemaReady: true,
      }
    )
      .then((res) => {
        if (cancelled) return;
        setHistory(res.items);
        setHistoryTotal(res.total);
        setHistoryHasMore(res.hasMore);
        setHistoryOffset(res.nextOffset || 0);
        setHistorySchemaReady(res.schemaReady);
        setHistorySchemaWarning(res.schemaWarning || null);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getSearchReportHistoryCached, historyQuery]);

  const handleLoadMore = async () => {
    if (!historyHasMore || historyLoadingMore) return;
    setHistoryLoadingMore(true);
    try {
      const res = await getSearchReportHistoryCached({ limit: HISTORY_PAGE_SIZE, offset: historyOffset, query: historyQuery });
      setHistory((curr) => [...curr, ...res.items]);
      setHistoryHasMore(res.hasMore);
      setHistoryOffset(res.nextOffset || historyOffset);
      setHistoryTotal(res.total);
      setHistorySchemaReady(res.schemaReady);
      setHistorySchemaWarning(res.schemaWarning || null);
    } finally {
      setHistoryLoadingMore(false);
    }
  };

  const schemaReady = summarySchemaReady && historySchemaReady;
  const schemaWarning = summarySchemaWarning || historySchemaWarning;

  if (coreLoading) {
    return (
      <div className="h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div>
        <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-transparent flex items-center gap-2">
          <BarChart3 className="w-7 h-7 text-primary" />
          Analizler
        </h1>
        <p className="text-muted-foreground mt-1">Kullanıcı analizi ve arama bazlı rapor geçmişi.</p>
      </div>

      <UsageView tier={tier} />

      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Toplam Arama</p>
          <p className="mt-2 text-2xl font-black text-foreground">{summary?.totalSearches ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Hazır Rapor</p>
          <p className="mt-2 text-2xl font-black text-emerald-300">
            {summary?.readyReports ?? 0}
            <span className="text-sm text-foreground/60 dark:text-foreground/40 ml-1">/ {summary?.totalReports ?? 0}</span>
          </p>
        </div>
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Ort. Fırsat Puanı</p>
          <p className="mt-2 text-2xl font-black text-primary">{summary?.averageOpportunityScore ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Son Rapor</p>
          <p className="mt-2 text-sm font-bold text-foreground/80">
            {summary?.lastReportAt ? new Date(summary.lastReportAt).toLocaleString() : "Henüz rapor yok"}
          </p>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Scrape Başarı</p>
          <p className="mt-2 text-2xl font-black text-emerald-300">
            {summary?.scrapeMetrics?.successRate ?? 0}%
          </p>
          <p className="text-[11px] text-foreground/60 dark:text-foreground/40 mt-1">
            completed: {summary?.scrapeMetrics?.completed ?? 0} | failed: {summary?.scrapeMetrics?.failed ?? 0}
          </p>
        </div>
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Boş Completed</p>
          <p className="mt-2 text-2xl font-black text-amber-200">
            {summary?.scrapeMetrics?.emptyCompleted ?? 0}
          </p>
          <p className="text-[11px] text-foreground/60 dark:text-foreground/40 mt-1">E-posta çıkmayan COMPLETED kayıt</p>
        </div>
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Skipped</p>
          <p className="mt-2 text-2xl font-black text-foreground">{summary?.scrapeMetrics?.skipped ?? 0}</p>
          <p className="text-[11px] text-foreground/60 dark:text-foreground/40 mt-1">Website olmayan veya atlanan kayıt</p>
        </div>
        <div className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
          <p className="text-xs text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Ort. Süre</p>
          <p className="mt-2 text-2xl font-black text-primary">
            {summary?.scrapeMetrics?.avgDurationMs ?? 0} ms
          </p>
          <p className="text-[11px] text-foreground/60 dark:text-foreground/40 mt-1">Sadece COMPLETED kayıtlar</p>
        </div>
      </section>

      {!schemaReady ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          {schemaWarning || "Rapor geçmişi geçici olarak devre dışı; migration bekleniyor."}
        </div>
      ) : null}
      {runtimeWarning ? (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-blue-100">
          {runtimeWarning}
        </div>
      ) : null}

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-foreground">Pazar Görünümü (Lead Seti)</h2>
        {leads.length > 0 ? (
          <div className="h-[220px] bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl overflow-hidden">
            <AnalyticsSlot results={leads} reportId={summary?.lastReadyReportId} />
          </div>
        ) : (
          <div className="text-sm text-foreground/70 dark:text-foreground/50 bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-6">
            Henüz lead yok. Önce keşif yapıp mail kilidini açın.
          </div>
        )}
      </div>

      <section className="bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <h2 className="text-lg font-bold text-foreground">Rapor Geçmişi</h2>
          <div className="flex items-center gap-2 w-full md:w-auto">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-foreground/60 dark:text-foreground/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={historyQueryInput}
                onChange={(e) => setHistoryQueryInput(e.target.value)}
                placeholder="Şehir veya anahtar kelime ara..."
                className="w-full h-10 rounded-xl bg-white dark:bg-white/5 dark:bg-black/30 border border-border/40 dark:border-border/10 pl-9 pr-3 text-sm text-foreground/80 placeholder:text-foreground/50 dark:placeholder:text-foreground/30 outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <button
              onClick={() => setHistoryQuery(historyQueryInput.trim())}
              className="h-10 px-4 rounded-xl bg-foreground text-black text-sm font-black hover:bg-gray-200 transition-all"
            >
              Filtrele
            </button>
          </div>
        </div>

        <div className="text-xs text-foreground/70 dark:text-foreground/50">{historyTotal} rapor kaydı</div>

        <div className="divide-y divide-border/10 border border-border/40 dark:border-border/10 rounded-2xl overflow-hidden bg-white dark:bg-white/5 dark:bg-black/20">
          {historyLoading ? (
            <div className="p-8 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-foreground/60" />
            </div>
          ) : history.length === 0 ? (
            <div className="p-8 text-sm text-foreground/60 dark:text-foreground/40 text-center">
              {historySchemaReady ? "Rapor kaydı bulunamadı." : "Rapor geçmişi veritabanı güncellemesi sonrası aktif olacak."}
            </div>
          ) : (
            history.map((item) => (
              <div key={item.id} className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                <div className="min-w-0">
                  <div className="text-sm font-black text-foreground line-clamp-1">{item.keyword}</div>
                  <div className="mt-1 text-xs text-foreground/70 dark:text-foreground/50 line-clamp-1">{item.city}</div>
                  <div className="mt-1 text-[11px] text-foreground/50 dark:text-foreground/30">{new Date(item.createdAt).toLocaleString()}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[11px] px-2 py-1 rounded border ${statusClass(item.status)}`}>{statusLabel(item.status)}</span>
                  <span className="text-xs text-foreground/60">
                    Fırsat: {typeof item.opportunityScore === "number" ? item.opportunityScore.toFixed(1) : "—"}
                  </span>
                  <Link
                    href={`/dashboard/analytics/report?reportId=${encodeURIComponent(item.id)}`}
                    className="text-xs font-black px-3 py-1.5 rounded-lg bg-primary text-foreground hover:bg-primary/90"
                  >
                    Raporu Aç
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>

        {historyHasMore ? (
          <div className="flex justify-center">
            <button
              onClick={handleLoadMore}
              disabled={historyLoadingMore}
              className="px-4 py-2 rounded-xl bg-foreground text-black text-xs font-black hover:bg-gray-200 disabled:opacity-60"
            >
              {historyLoadingMore ? "Yükleniyor..." : "Daha Fazla"}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
