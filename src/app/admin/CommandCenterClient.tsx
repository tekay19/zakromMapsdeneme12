"use client";

import {
    Users,
    UserPlus,
    Coins,
    Search,
    MapPin,
    AlertTriangle,
    Webhook,
    DollarSign,
} from "lucide-react";

type Stats = {
    totalUsers: number;
    todayUsers: number;
    todayCreditsSpent: number;
    todaySearches: number;
    totalPlaces: number;
    failedScrapes24h: number;
    failedWebhooks: number;
    mrr: number;
    usersByTier: { tier: string; count: number }[];
};

type Transaction = {
    id: string;
    amount: number;
    type: string;
    description: string | null;
    createdAt: string;
    user: { email: string | null; name: string | null };
};

type AuditEntry = {
    id: string;
    action: string;
    createdAt: string;
    ip: string | null;
    actor: { email: string | null; name: string | null } | null;
};

type Props = {
    stats: Stats;
    recentTransactions: Transaction[];
    recentAuditLogs: AuditEntry[];
};

function MetricCard({
    icon: Icon,
    label,
    value,
    subValue,
    color = "text-foreground",
    bgColor = "bg-foreground/5",
}: {
    icon: any;
    label: string;
    value: React.ReactNode;
    subValue?: string;
    color?: string;
    bgColor?: string;
}) {
    return (
        <div className="flex flex-col justify-between gap-4 p-6 rounded-3xl bg-zinc-900/40 border border-zinc-800/60 shadow-none transition-all duration-300 group overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent pointer-events-none" />

            <div className="flex justify-between items-start relative z-10">
                <div className={`p-3.5 rounded-2xl ${bgColor} ring-1 ring-inset ring-white/5 group-hover:scale-110 transition-transform duration-300`}>
                    <Icon className={`w-6 h-6 ${color}`} />
                </div>
            </div>

            <div className="relative z-10 mt-2">
                <p className="text-sm font-semibold text-zinc-400 mb-1">{label}</p>
                <div className="flex items-baseline gap-2">
                    <p className="text-3xl font-black tracking-tighter text-zinc-50">{value}</p>
                    {subValue && (
                        <p className="text-sm font-medium text-zinc-500">{subValue}</p>
                    )}
                </div>
            </div>
        </div>
    );
}

export function CommandCenterClient({ stats, recentTransactions, recentAuditLogs }: Props) {
    return (
        <div className="space-y-8">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                    <h1 className="text-4xl font-black tracking-tighter bg-gradient-to-r from-white to-zinc-500 bg-clip-text text-transparent">
                        Sistem Özeti
                    </h1>
                    <p className="text-zinc-400 font-medium mt-1">
                        Platformun genel durumu ve anlık veriler
                    </p>
                </div>
            </div>

            {/* Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <MetricCard
                    icon={Users}
                    label="Toplam Kullanıcı"
                    value={<span suppressHydrationWarning>{stats.totalUsers.toLocaleString("tr-TR")}</span>}
                    color="text-blue-500"
                    bgColor="bg-blue-500/10"
                />
                <MetricCard
                    icon={UserPlus}
                    label="Bugün Kayıt"
                    value={stats.todayUsers}
                    color="text-green-500"
                    bgColor="bg-green-500/10"
                />
                <MetricCard
                    icon={DollarSign}
                    label="MRR"
                    value={<span suppressHydrationWarning>{`$${stats.mrr.toLocaleString("en-US")}`}</span>}
                    color="text-emerald-500"
                    bgColor="bg-emerald-500/10"
                />
                <MetricCard
                    icon={Search}
                    label="Bugün Arama"
                    value={stats.todaySearches}
                    color="text-indigo-500"
                    bgColor="bg-indigo-500/10"
                />
                <MetricCard
                    icon={Coins}
                    label="Bugün Harcanan Kredi"
                    value={<span suppressHydrationWarning>{stats.todayCreditsSpent.toLocaleString("tr-TR")}</span>}
                    color="text-amber-500"
                    bgColor="bg-amber-500/10"
                />
                <MetricCard
                    icon={MapPin}
                    label="Toplam İşletme"
                    value={<span suppressHydrationWarning>{stats.totalPlaces.toLocaleString("tr-TR")}</span>}
                    color="text-purple-500"
                    bgColor="bg-purple-500/10"
                />
                <MetricCard
                    icon={AlertTriangle}
                    label="Başarısız Scrape (24s)"
                    value={stats.failedScrapes24h}
                    color={stats.failedScrapes24h > 50 ? "text-red-500" : "text-orange-500"}
                    bgColor={stats.failedScrapes24h > 50 ? "bg-red-500/10" : "bg-orange-500/10"}
                />
                <MetricCard
                    icon={Webhook}
                    label="Hatalı Webhook"
                    value={stats.failedWebhooks}
                    color={stats.failedWebhooks > 0 ? "text-red-500" : "text-green-500"}
                    bgColor={stats.failedWebhooks > 0 ? "bg-red-500/10" : "bg-green-500/10"}
                />
            </div>

            {/* Users by Tier */}
            <div className="p-6 rounded-3xl bg-zinc-900/40 border border-zinc-800/60 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 p-32 bg-blue-500/10 rounded-full blur-[80px] -z-10 pointer-events-none transform translate-x-1/2 -translate-y-1/2" />
                <h2 className="text-lg font-bold mb-6 text-zinc-100">Kullanıcı Paket Dağılımı</h2>
                <div className="flex flex-wrap gap-4">
                    {stats.usersByTier.map((t) => (
                        <div key={t.tier} className="flex flex-col gap-1 min-w-[120px] p-4 rounded-2xl bg-zinc-800/50 border border-zinc-700/50">
                            <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">{t.tier}</span>
                            <span className="text-2xl font-black text-zinc-100">{t.count} <span className="text-sm font-medium text-zinc-400">kişi</span></span>
                        </div>
                    ))}
                </div>
            </div>

            {/* Two-column: Recent Transactions + Audit Log */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Recent Transactions */}
                <div className="p-6 rounded-3xl bg-zinc-900/40 border border-zinc-800/60 shadow-sm">
                    <h2 className="text-lg font-bold mb-6 text-zinc-100">Son Kredi Hareketleri</h2>
                    <div className="space-y-4">
                        {recentTransactions.map((t) => (
                            <div
                                key={t.id}
                                className="flex items-center justify-between p-4 rounded-2xl bg-zinc-800/30 hover:bg-zinc-800/50 transition-colors border border-zinc-700/30"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold truncate text-zinc-100">
                                        {t.user.email || t.user.name || "—"}
                                    </p>
                                    <p className="text-xs font-medium text-zinc-400 mt-0.5">
                                        {t.type} · {t.description?.slice(0, 40) || "—"}
                                    </p>
                                </div>
                                <span
                                    className={`text-base font-black ml-4 ${t.amount >= 0
                                        ? "text-emerald-500"
                                        : "text-red-500"
                                        }`}
                                >
                                    {t.amount >= 0 ? "+" : ""}
                                    {t.amount}
                                </span>
                            </div>
                        ))}
                        {recentTransactions.length === 0 && (
                            <div className="py-10 text-center">
                                <p className="text-sm font-semibold text-zinc-400">Henüz hareket yok.</p>
                            </div>
                        )}
                    </div>
                </div>

                {/* Audit Log */}
                <div className="p-6 rounded-3xl bg-zinc-900/40 border border-zinc-800/60 shadow-sm">
                    <h2 className="text-lg font-bold mb-6 text-zinc-100">Son Aktiviteler</h2>
                    <div className="space-y-4">
                        {recentAuditLogs.map((l) => (
                            <div
                                key={l.id}
                                className="flex items-center justify-between p-4 rounded-2xl bg-zinc-800/30 hover:bg-zinc-800/50 transition-colors border border-zinc-700/30"
                            >
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold truncate text-zinc-100">
                                        {l.actor?.email || l.actor?.name || "Sistem"}
                                    </p>
                                    <p className="text-xs font-medium text-zinc-400 mt-0.5">
                                        {l.action}
                                    </p>
                                </div>
                                <div className="px-3 py-1 rounded-full bg-zinc-700/50 ml-4">
                                    <span className="text-[10px] font-bold text-zinc-300 whitespace-nowrap" suppressHydrationWarning>
                                        {new Date(l.createdAt).toLocaleTimeString("tr-TR", {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                        })}
                                    </span>
                                </div>
                            </div>
                        ))}
                        {recentAuditLogs.length === 0 && (
                            <div className="py-10 text-center">
                                <p className="text-sm font-semibold text-zinc-400">Aktivite bulunamadı.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
