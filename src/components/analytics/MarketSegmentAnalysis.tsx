"use client";

import type { QualityOpportunityPoint } from "@/lib/analysis/strategy-engine";
import { cn } from "@/lib/utils";
import {
    PieChart,
    Pie,
    Cell,
    ResponsiveContainer,
    Tooltip,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
} from "recharts";
import {
    Globe,
    Star,
    TrendingUp,
    Users,
    Zap,
    AlertTriangle,
    Layers,
} from "lucide-react";

/* ─── segment meta ─── */
const SEGMENT_META: Record<
    QualityOpportunityPoint["tag"],
    { label: string; color: string; bg: string; border: string; icon: React.ReactNode; desc: string }
> = {
    DIJITAL_BOSLUK: {
        label: "Dijital Boşluk",
        color: "#22d3ee",
        bg: "bg-cyan-500/10",
        border: "border-cyan-500/20",
        icon: <Globe className="w-5 h-5 text-cyan-400" />,
        desc: "Puanı yüksek ama web/sosyal medya varlığı zayıf işletmeler. Dijital pazarlama hizmeti satışı için yüksek potansiyel.",
    },
    ITIBAR_REHAB: {
        label: "İtibar Rehabilitasyonu",
        color: "#f43f5e",
        bg: "bg-rose-500/10",
        border: "border-rose-500/20",
        icon: <AlertTriangle className="w-5 h-5 text-rose-400" />,
        desc: "Yorum sayısı yüksek ama puanı düşük işletmeler. Yorum yönetimi ve müşteri deneyimi danışmanlığı satışı için uygun.",
    },
    HIZLI_KAZANC: {
        label: "Hızlı Kazanım",
        color: "#10b981",
        bg: "bg-emerald-500/10",
        border: "border-emerald-500/20",
        icon: <Zap className="w-5 h-5 text-emerald-400" />,
        desc: "Hem dijital hem kalite skoru düşük işletmeler. Paket teklif (web + SEO + yorum) ile dönüşüm şansı en yüksek segment.",
    },
};

interface SegmentStats {
    tag: QualityOpportunityPoint["tag"];
    count: number;
    percentage: number;
    avgRating: number;
    avgReviews: number;
    avgDigitalScore: number;
    avgQualityScore: number;
    avgOpportunityGap: number;
}

function buildSegmentStats(items: QualityOpportunityPoint[]): SegmentStats[] {
    const groups: Record<QualityOpportunityPoint["tag"], QualityOpportunityPoint[]> = {
        DIJITAL_BOSLUK: [],
        ITIBAR_REHAB: [],
        HIZLI_KAZANC: [],
    };

    for (const item of items) {
        groups[item.tag].push(item);
    }

    const total = items.length || 1;

    return (Object.entries(groups) as [QualityOpportunityPoint["tag"], QualityOpportunityPoint[]][])
        .map(([tag, group]) => {
            const count = group.length;
            if (count === 0)
                return {
                    tag,
                    count: 0,
                    percentage: 0,
                    avgRating: 0,
                    avgReviews: 0,
                    avgDigitalScore: 0,
                    avgQualityScore: 0,
                    avgOpportunityGap: 0,
                };

            return {
                tag,
                count,
                percentage: Math.round((count / total) * 100),
                avgRating: +(group.reduce((s, p) => s + p.rating, 0) / count).toFixed(1),
                avgReviews: Math.round(group.reduce((s, p) => s + p.reviews, 0) / count),
                avgDigitalScore: Math.round(group.reduce((s, p) => s + p.digitalScore, 0) / count),
                avgQualityScore: Math.round(group.reduce((s, p) => s + p.qualityScore, 0) / count),
                avgOpportunityGap: +(group.reduce((s, p) => s + p.opportunityGapScore, 0) / count).toFixed(1),
            };
        })
        .sort((a, b) => b.count - a.count);
}

/* ─── custom tooltip ─── */
function PieTooltip({ active, payload }: { active?: boolean; payload?: Array<{ name: string; value: number }> }) {
    if (!active || !payload?.[0]) return null;
    return (
        <div className="bg-white dark:bg-white/5 dark:bg-black/80 backdrop-blur-md border border-border/40 dark:border-border/10 rounded-lg px-3 py-2 text-xs text-foreground shadow-xl">
            <span className="font-bold">{payload[0].name}</span>: {payload[0].value} işletme
        </div>
    );
}

/* ─── main component ─── */
export function MarketSegmentAnalysis({ items }: { items: QualityOpportunityPoint[] }) {
    if (!items || items.length === 0) {
        return (
            <div className="rounded-xl border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 dark:bg-black/20 p-6 text-sm text-foreground/70 dark:text-foreground/50 text-center">
                Segment analizi oluşturulamadı — henüz yeterli veri yok.
            </div>
        );
    }

    const segments = buildSegmentStats(items);
    const activeSegments = segments.filter((s) => s.count > 0);

    const pieData = activeSegments.map((s) => ({
        name: SEGMENT_META[s.tag].label,
        value: s.count,
        color: SEGMENT_META[s.tag].color,
    }));

    const barData = activeSegments.map((s) => ({
        name: SEGMENT_META[s.tag].label,
        dijital: s.avgDigitalScore,
        kalite: s.avgQualityScore,
        color: SEGMENT_META[s.tag].color,
    }));

    return (
        <div className="space-y-6">
            {/* Summary row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="flex items-center gap-3 bg-white dark:bg-white/5 rounded-2xl border border-border/40 dark:border-border/10 p-4">
                    <Layers className="w-6 h-6 text-primary shrink-0" />
                    <div>
                        <p className="text-2xl font-black text-foreground">{items.length}</p>
                        <p className="text-[11px] text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Toplam Analiz Edilen</p>
                    </div>
                </div>
                <div className="flex items-center gap-3 bg-white dark:bg-white/5 rounded-2xl border border-border/40 dark:border-border/10 p-4">
                    <Users className="w-6 h-6 text-purple-400 shrink-0" />
                    <div>
                        <p className="text-2xl font-black text-foreground">{activeSegments.length}</p>
                        <p className="text-[11px] text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">Aktif Segment</p>
                    </div>
                </div>
                <div className="flex items-center gap-3 bg-white dark:bg-white/5 rounded-2xl border border-border/40 dark:border-border/10 p-4">
                    <TrendingUp className="w-6 h-6 text-amber-400 shrink-0" />
                    <div>
                        <p className="text-2xl font-black text-foreground">
                            {activeSegments.length > 0
                                ? activeSegments.reduce((best, s) => (s.count > best.count ? s : best), activeSegments[0]).tag ===
                                    "DIJITAL_BOSLUK"
                                    ? "Dijital"
                                    : activeSegments.reduce((best, s) => (s.count > best.count ? s : best), activeSegments[0]).tag ===
                                        "ITIBAR_REHAB"
                                        ? "İtibar"
                                        : "Hızlı"
                                : "—"}
                        </p>
                        <p className="text-[11px] text-foreground/60 dark:text-foreground/40 uppercase tracking-wider">En Büyük Segment</p>
                    </div>
                </div>
            </div>

            {/* Charts: Pie + Bar side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Pie Chart */}
                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-2xl border border-border/40 dark:border-border/10 p-5">
                    <h4 className="text-sm font-bold text-foreground/80 mb-4 flex items-center gap-2">
                        <Users className="w-4 h-4 text-foreground/70 dark:text-foreground/50" /> Segment Dağılımı
                    </h4>
                    <div className="h-[220px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={pieData}
                                    dataKey="value"
                                    nameKey="name"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={85}
                                    paddingAngle={3}
                                    strokeWidth={0}
                                >
                                    {pieData.map((entry, idx) => (
                                        <Cell key={`cell-${idx}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <Tooltip content={<PieTooltip />} />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                    {/* Legend */}
                    <div className="flex flex-wrap justify-center gap-4 mt-2">
                        {pieData.map((entry) => (
                            <div key={entry.name} className="flex items-center gap-2 text-xs text-foreground/60">
                                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                                {entry.name}
                            </div>
                        ))}
                    </div>
                </div>

                {/* Bar Chart: Dijital vs Kalite per segment */}
                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-2xl border border-border/40 dark:border-border/10 p-5">
                    <h4 className="text-sm font-bold text-foreground/80 mb-4 flex items-center gap-2">
                        <Star className="w-4 h-4 text-foreground/70 dark:text-foreground/50" /> Segment Ortalamaları
                    </h4>
                    <div className="h-[220px]">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={barData} barGap={4}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#333" vertical={false} />
                                <XAxis dataKey="name" stroke="#666" tick={{ fill: "#888", fontSize: 11 }} />
                                <YAxis stroke="#666" tick={{ fill: "#888", fontSize: 11 }} domain={[0, 100]} />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: "#171717",
                                        borderColor: "#333",
                                        color: "#fff",
                                        borderRadius: "8px",
                                    }}
                                    itemStyle={{ color: "#fff" }}
                                    cursor={{ fill: "rgba(255,255,255,0.05)" }}
                                />
                                <Bar dataKey="dijital" name="Dijital Skor" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={24} />
                                <Bar dataKey="kalite" name="Kalite Skor" fill="#a855f7" radius={[4, 4, 0, 0]} barSize={24} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            {/* Segment cards */}
            <div className="space-y-4">
                {segments.map((seg) => {
                    const meta = SEGMENT_META[seg.tag];
                    if (seg.count === 0) return null;
                    return (
                        <div
                            key={seg.tag}
                            className={cn(
                                "relative rounded-2xl border p-5 transition-all hover:scale-[1.005]",
                                meta.bg,
                                meta.border
                            )}
                        >
                            {/* Header */}
                            <div className="flex items-start justify-between gap-4 mb-4">
                                <div className="flex items-center gap-3">
                                    <div className={cn("p-2 rounded-xl", meta.bg, meta.border, "border")}>{meta.icon}</div>
                                    <div>
                                        <h4 className="text-base font-bold text-foreground">{meta.label}</h4>
                                        <p className="text-xs text-foreground/70 dark:text-foreground/50 mt-0.5 max-w-lg">{meta.desc}</p>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <span className="text-2xl font-black text-foreground">{seg.count}</span>
                                    <span className="text-sm text-foreground/60 dark:text-foreground/40 ml-1">işletme</span>
                                    <p className="text-xs text-foreground/60 dark:text-foreground/40">%{seg.percentage}</p>
                                </div>
                            </div>

                            {/* Metrics */}
                            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-xl px-3 py-2.5">
                                    <p className="text-[10px] text-foreground/60 dark:text-foreground/40 uppercase font-bold">Ort. Puan</p>
                                    <p className="text-lg font-black text-foreground flex items-center gap-1">
                                        {seg.avgRating}
                                        <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
                                    </p>
                                </div>
                                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-xl px-3 py-2.5">
                                    <p className="text-[10px] text-foreground/60 dark:text-foreground/40 uppercase font-bold">Ort. Yorum</p>
                                    <p className="text-lg font-black text-foreground">{seg.avgReviews}</p>
                                </div>
                                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-xl px-3 py-2.5">
                                    <p className="text-[10px] text-foreground/60 dark:text-foreground/40 uppercase font-bold">Dijital Skor</p>
                                    <div className="flex items-center gap-2">
                                        <p className="text-lg font-black text-blue-400">{seg.avgDigitalScore}%</p>
                                        <div className="flex-1 h-1.5 bg-white dark:bg-white/10 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-blue-500 rounded-full transition-all"
                                                style={{ width: `${seg.avgDigitalScore}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-xl px-3 py-2.5">
                                    <p className="text-[10px] text-foreground/60 dark:text-foreground/40 uppercase font-bold">Kalite Skor</p>
                                    <div className="flex items-center gap-2">
                                        <p className="text-lg font-black text-purple-400">{seg.avgQualityScore}%</p>
                                        <div className="flex-1 h-1.5 bg-white dark:bg-white/10 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-purple-500 rounded-full transition-all"
                                                style={{ width: `${seg.avgQualityScore}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="bg-white dark:bg-white/5 dark:bg-black/20 rounded-xl px-3 py-2.5">
                                    <p className="text-[10px] text-foreground/60 dark:text-foreground/40 uppercase font-bold">Fırsat Açığı</p>
                                    <p className="text-lg font-black text-amber-400 flex items-center gap-1">
                                        <TrendingUp className="w-4 h-4" />
                                        {seg.avgOpportunityGap}
                                    </p>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
