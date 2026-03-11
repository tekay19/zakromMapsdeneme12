"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, BarChart3, Loader2 } from "lucide-react";

import { AnalyticsReportView } from "@/components/AnalyticsReportView";
import { useDashboardData } from "@/components/dashboard/DashboardDataProvider";
import type {
  DashboardSearchReportDetail as SearchReportDetail,
  DashboardSearchReportHistoryItem as SearchReportHistoryItem,
} from "@/lib/dashboard/types";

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

function AnalyticsReportPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    getSearchReportHistory: getSearchReportHistoryCached,
    getSearchReportDetail: getSearchReportDetailCached,
  } = useDashboardData();
  const reportIdFromQuery = searchParams.get("reportId");

  const [history, setHistory] = useState<SearchReportHistoryItem[]>([]);
  const [historySchemaReady, setHistorySchemaReady] = useState(true);
  const [historySchemaWarning, setHistorySchemaWarning] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<SearchReportDetail | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoadingHistory(true);
    getSearchReportHistoryCached({ limit: 80, offset: 0 })
      .then((res) => {
        setHistory(res.items);
        setHistorySchemaReady(res.schemaReady);
        setHistorySchemaWarning(res.schemaWarning || null);
        const queryInList = res.items.find((item) => item.id === reportIdFromQuery);
        const firstReady = res.items.find((item) => item.status === "READY");
        const fallback = firstReady || res.items[0] || null;
        const initial = queryInList || fallback;
        setSelectedReportId(initial?.id || null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Rapor geçmişi yüklenemedi."))
      .finally(() => setLoadingHistory(false));
  }, [getSearchReportHistoryCached, reportIdFromQuery]);

  useEffect(() => {
    if (!selectedReportId) {
      setSelectedReport(null);
      return;
    }
    setLoadingDetail(true);
    setError(null);
    getSearchReportDetailCached(selectedReportId)
      .then((report) => setSelectedReport(report))
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Rapor yüklenemedi.");
      })
      .finally(() => setLoadingDetail(false));
  }, [getSearchReportDetailCached, selectedReportId]);

  const selectedHistory = useMemo(
    () => history.find((item) => item.id === selectedReportId) || null,
    [history, selectedReportId]
  );

  const handleSelect = (reportId: string) => {
    void getSearchReportDetailCached(reportId).catch(() => {
      // ignore background prefetch failure
    });
    setSelectedReportId(reportId);
    router.replace(`/dashboard/analytics/report?reportId=${encodeURIComponent(reportId)}`);
  };

  if (loadingHistory) {
    return (
      <div className="h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-4">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard/analytics"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm font-bold text-foreground hover:bg-gray-50 dark:hover:bg-white/10 transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-transparent flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-primary" />
              Detaylı Pazar Raporu
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {selectedHistory ? `${selectedHistory.keyword} • ${selectedHistory.city}` : "Rapor görüntüleniyor"}
            </p>
          </div>
        </div>

        {/* Report Selector (Replaces Sidebar) */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-foreground/60 dark:text-foreground/40 font-medium hidden md:inline-block">Rapor Geçmişi:</span>
          <select
            className="bg-white dark:bg-white/5 dark:bg-black/40 border border-border/40 dark:border-border/10 text-foreground text-sm rounded-xl px-3 py-2 min-w-[200px] outline-none focus:border-primary/50"
            value={selectedReportId || ""}
            onChange={(e) => handleSelect(e.target.value)}
          >
            {history.length === 0 ? <option value="">Kayıt Yok</option> : null}
            {history.map(item => (
              <option key={item.id} value={item.id}>
                {item.keyword} - {item.city} ({new Date(item.createdAt).toLocaleDateString()})
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">
          {error}
        </div>
      ) : null}

      {!historySchemaReady ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          {historySchemaWarning || "Rapor ekranı veritabanı güncellemesi sonrası aktif olacak."}
        </div>
      ) : null}

      {/* Main Content (Full Width) */}
      <div className="relative min-h-[600px]">
        {!historySchemaReady && history.length === 0 ? (
          <div className="h-[60vh] flex items-center justify-center text-sm text-foreground/60 bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-6">
            Rapor ekranı veritabanı güncellemesi sonrası aktif olacak.
          </div>
        ) : !selectedReport ? (
          <div className="h-[60vh] flex items-center justify-center text-sm text-foreground/70 dark:text-foreground/50 bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-6">
            Görüntülemek için bir rapor seçin.
          </div>
        ) : selectedReport.status !== "READY" || !selectedReport.snapshot ? (
          <div className="h-[60vh] flex items-center justify-center bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 rounded-2xl p-8">
            <div className="max-w-xl text-center">
              <h3 className="text-xl font-black text-foreground">{statusLabel(selectedReport.status)}</h3>
              <p className="text-sm text-foreground/60 mt-2">
                {selectedReport.errorReason || "Bu rapor için snapshot üretilemedi. Aynı sorguyu yeniden çalıştırarak güncel rapor oluşturabilirsiniz."}
              </p>
            </div>
          </div>
        ) : (
          <AnalyticsReportView snapshot={selectedReport.snapshot} />
        )}

        {loadingDetail ? (
          <div className="absolute inset-0 rounded-2xl bg-white dark:bg-white/5 dark:bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center">
            <div className="inline-flex items-center gap-2 rounded-xl bg-white dark:bg-white/5 dark:bg-black/80 border border-border/50 dark:border-border/15 px-4 py-3 text-sm font-bold text-foreground shadow-2xl">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              Rapor yükleniyor...
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function AnalyticsReportPage() {
  return (
    <Suspense
      fallback={
        <div className="h-[60vh] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      }
    >
      <AnalyticsReportPageContent />
    </Suspense>
  );
}
