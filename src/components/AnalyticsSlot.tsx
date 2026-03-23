"use client";

import Link from "next/link";
import { TrendingUp, Star } from "lucide-react";
import { PlaceResult } from "@/lib/types";
import { useMemo } from "react";

export function AnalyticsSlot({ results, reportId }: { results: PlaceResult[]; reportId?: string | null }) {
  const stats = useMemo(() => {
    if (!results || results.length === 0) return null;
    const totalReviews = results.reduce((acc, curr) => acc + (curr.user_ratings_total || 0), 0);
    const avgRating = results.reduce((acc, curr) => acc + (curr.rating || 0), 0) / (results.length || 1);
    return { totalReviews, avgRating };
  }, [results]);

  if (!results || results.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">
        Waiting for data to analyze...
      </div>
    );
  }

  return (
    <Link
      href={reportId ? `/dashboard/analytics/report?reportId=${encodeURIComponent(reportId)}` : "/dashboard/analytics/report"}
      className="w-full h-full p-6 flex flex-col justify-between relative group cursor-pointer block"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-blue-500/5 to-purple-500/5 group-hover:from-blue-500/10 group-hover:to-purple-500/10 transition-all rounded-inherit" />

      <div className="relative">
        <h3 className="text-lg font-bold text-foreground flex items-center gap-2 mb-1">
          <TrendingUp className="w-5 h-5 text-purple-400" />
          Market Analysis
        </h3>
        <p className="text-sm text-muted-foreground">Open the detailed report page</p>
      </div>

      <div className="relative grid grid-cols-2 gap-4 mt-4">
        <div className="bg-white/5 bg-black/20 p-3 rounded-lg border border-border/5">
          <div className="text-[10px] text-muted-foreground uppercase font-bold">Avg. Rating</div>
          <div className="text-xl font-bold text-foreground flex items-center gap-1">
            {stats?.avgRating.toFixed(1)} <Star className="w-3 h-3 text-yellow-500 fill-yellow-500" />
          </div>
        </div>
        <div className="bg-white/5 bg-black/20 p-3 rounded-lg border border-border/5">
          <div className="text-[10px] text-muted-foreground uppercase font-bold">Total Reviews</div>
          <div className="text-xl font-bold text-foreground">{(stats?.totalReviews || 0).toLocaleString()}</div>
        </div>
      </div>

      <div className="relative mt-4 flex items-center justify-center w-full py-2 rounded-lg bg-white/5 border border-border/5 text-xs font-medium text-foreground group-hover:bg-primary group-hover:border-primary transition-all">
        Open Report Page
      </div>
    </Link>
  );
}


