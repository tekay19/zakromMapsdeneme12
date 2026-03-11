"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { BarChart, Star, Users } from "lucide-react";
import {
  BarChart as RechartsBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

import { cn } from "@/lib/utils";
import type { SearchReportSnapshotV1 } from "@/lib/analysis/search-report-snapshot";
import type { PlaceResult } from "@/lib/types";
import { MarketSegmentAnalysis } from "@/components/analytics/MarketSegmentAnalysis";
import { SwotMatrix } from "@/components/analytics/SwotMatrix";

const AnalyticsMap = dynamic(
  () => import("@/components/AnalyticsMap").then((mod) => mod.AnalyticsMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-[420px] w-full rounded-xl border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 dark:bg-black/30 animate-pulse" />
    ),
  }
);

export function AnalyticsReportView({ snapshot }: { snapshot: SearchReportSnapshotV1 }) {
  const stats = snapshot.totals;
  const ratingData = snapshot.ratingDistribution;
  const qualityData = snapshot.qualityLeaderboard || [];
  const strategy = snapshot.strategy;
  const topOpportunity = strategy.swotDetailed.opportunities[0];

  const mapResults = useMemo<PlaceResult[]>(
    () =>
      (snapshot.mapPoints || []).map((point) => ({
        place_id: point.placeId,
        name: point.name,
        rating: point.rating,
        user_ratings_total: point.reviews,
        location: {
          latitude: point.lat,
          longitude: point.lng,
        },
      })),
    [snapshot.mapPoints]
  );

  return (
    <div className="space-y-8">
      {/* 1. MAP SECTION (Top, Full Width) */}
      <div className="bg-white dark:bg-white/5 p-1 rounded-3xl border border-border/40 dark:border-border/10 overflow-hidden shadow-2xl">
        <div className="h-[450px] w-full relative">
          <div className="absolute top-4 left-4 z-10 bg-white dark:bg-white/5 dark:bg-black/60 backdrop-blur-md border border-border/40 dark:border-border/10 px-4 py-2 rounded-xl">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <BarChart className="w-4 h-4 text-primary" /> İş Haritası (Heatmap)
            </h3>
          </div>
          <AnalyticsMap results={mapResults} />
        </div>
      </div>

      {/* 2. METRICS GRID */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-white/5 p-5 rounded-2xl border border-border/40 dark:border-border/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors group">
          <div className="text-foreground/60 dark:text-foreground/40 text-xs mb-2 font-bold uppercase tracking-widest group-hover:text-foreground/60">ORT. PUAN</div>
          <div className="text-3xl font-black text-foreground flex items-center gap-2">
            {stats.avgRating.toFixed(1)} <Star className="w-5 h-5 text-yellow-500 fill-yellow-500" />
          </div>
        </div>
        <div className="bg-white dark:bg-white/5 p-5 rounded-2xl border border-border/40 dark:border-border/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors group">
          <div className="text-foreground/60 dark:text-foreground/40 text-xs mb-2 font-bold uppercase tracking-widest group-hover:text-foreground/60">TOPLAM YORUM</div>
          <div className="text-3xl font-black text-foreground">{stats.totalReviews.toLocaleString()}</div>
        </div>
        <div className="bg-white dark:bg-white/5 p-5 rounded-2xl border border-border/40 dark:border-border/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors group">
          <div className="text-foreground/60 dark:text-foreground/40 text-xs mb-2 font-bold uppercase tracking-widest group-hover:text-foreground/60">TELEFON VAR</div>
          <div className="text-3xl font-black text-emerald-400">{stats.withPhone}</div>
        </div>
        <div className="bg-white dark:bg-white/5 p-5 rounded-2xl border border-border/40 dark:border-border/10 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors group">
          <div className="text-foreground/60 dark:text-foreground/40 text-xs mb-2 font-bold uppercase tracking-widest group-hover:text-foreground/60">WEB SİTESİ VAR</div>
          <div className="text-3xl font-black text-blue-400">{stats.withWebsite}</div>
        </div>
      </div>

      {/* 3. MARKET OPPORTUNITY SUMMARY */}
      <div className="bg-gradient-to-r from-indigo-900/30 to-purple-900/20 p-8 rounded-3xl border border-indigo-500/20 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-indigo-500/20 border border-indigo-500/30">
              <Star className="w-5 h-5 text-indigo-300 fill-indigo-300" />
            </div>
            <span className="text-sm font-bold text-indigo-200 uppercase tracking-widest">PAZAR FIRSATI ÖZETİ</span>
          </div>

          <p className="text-2xl md:text-3xl font-bold text-foreground leading-tight max-w-4xl">
            {topOpportunity?.title || "Pazar dengeli görünüyor."}
          </p>

          {topOpportunity ? (
            <p className="text-lg text-foreground/60 mt-4 max-w-3xl leading-relaxed">
              {topOpportunity.evidence}
            </p>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-3">
            <span
              className={cn(
                "text-xs font-bold px-3 py-1.5 rounded-lg border",
                strategy.saturation.level === "LOW"
                  ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                  : "bg-white dark:bg-white/5 border-border/40 dark:border-border/10 text-foreground/70 dark:text-foreground/50"
              )}
            >
              {strategy.saturation.description}
            </span>
            <span
              className={cn(
                "text-xs font-bold px-3 py-1.5 rounded-lg border",
                strategy.digitalMaturity.level === "UNDERSERVED"
                  ? "bg-blue-500/10 border-blue-500/20 text-blue-300"
                  : "bg-white dark:bg-white/5 border-border/40 dark:border-border/10 text-foreground/70 dark:text-foreground/50"
              )}
            >
              {strategy.digitalMaturity.level === "UNDERSERVED" ? "Dijital Açlık Var" : "Dijital Olgunluk Yüksek"}
            </span>
          </div>
        </div>
      </div>


      {/* 4. DETAILED ANALYSIS STACK (Stacked by user request) */}
      <div className="space-y-6">
        {/* Rating Distribution (Full Width) */}
        <div className="bg-white dark:bg-white/5 p-6 rounded-3xl border border-border/40 dark:border-border/10">
          <h3 className="text-lg font-bold text-foreground mb-6 flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-400" /> Puan Dağılımı
          </h3>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RechartsBarChart data={ratingData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
                <XAxis dataKey="name" stroke="#666" tick={{ fill: "#888", fontSize: 12 }} />
                <YAxis stroke="#666" tick={{ fill: "#888", fontSize: 12 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#171717", borderColor: "#333", color: "#fff", borderRadius: "8px" }}
                  itemStyle={{ color: "#fff" }}
                  cursor={{ fill: "rgba(255,255,255,0.05)" }}
                />
                <Bar dataKey="count" fill="#8b5cf6" radius={[6, 6, 0, 0]} barSize={40} />
              </RechartsBarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Market Segment Analysis (Full Width) */}
        <div className="bg-white dark:bg-white/5 p-6 rounded-3xl border border-border/40 dark:border-border/10">
          <h3 className="text-lg font-bold text-foreground mb-2 flex items-center gap-2">
            <BarChart className="w-5 h-5 text-indigo-400" /> Pazar Segment Analizi
          </h3>
          <p className="text-xs text-foreground/60 dark:text-foreground/40 mb-6">
            İşletmelerin dijital olgunluk, itibar ve potansiyel kazanım segmentlerine göre dağılımı.
          </p>
          <MarketSegmentAnalysis items={qualityData} />
        </div>
      </div>

      {/* 5. SWOT MATRIX */}
      <div className="bg-white dark:bg-white/5 p-8 rounded-3xl border border-border/40 dark:border-border/10">
        <h3 className="text-xl font-bold text-foreground mb-6 flex items-center gap-3">
          <div className="p-2 bg-cyan-500/10 rounded-lg">
            <Users className="w-5 h-5 text-cyan-300" />
          </div>
          SWOT Analizi
        </h3>
        <SwotMatrix strategy={strategy} />
      </div>

      {/* 6. ACTION PLAN */}
      {strategy.actionPlan.length > 0 ? (
        <div className="bg-gradient-to-b from-foreground/5 to-transparent p-8 rounded-3xl border border-border/40 dark:border-border/10">
          <h3 className="text-xl font-bold text-foreground mb-6">Aksiyon Planı</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {strategy.actionPlan.map((plan, index) => (
              <article key={`${plan.title}-${index}`} className="group rounded-2xl border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 dark:bg-black/40 p-6 space-y-4 hover:border-border/60 dark:hover:border-border/20 transition-all">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-base font-bold text-foreground group-hover:text-primary transition-colors">{plan.title}</h4>
                  <span className="text-[10px] uppercase font-bold px-2 py-1 rounded border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 text-foreground/60">
                    {plan.priority}
                  </span>
                </div>
                <ul className="space-y-3">
                  {plan.steps.map((step, stepIdx) => (
                    <li key={`${plan.title}-${stepIdx}`} className="flex items-start gap-2 text-sm text-foreground/70">
                      <span className="mt-1.5 w-1 h-1 rounded-full bg-foreground/30 shrink-0" />
                      {step}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
