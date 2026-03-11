"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, PlayCircle } from "lucide-react";

type Webhook = {
    id: string;
    eventId: string;
    type: string;
    livemode: boolean;
    receivedAt: string;
    processedAt: string | null;
    lastError: string | null;
};

type Props = {
    webhooks: Webhook[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
    filters: { type: string; status: string };
    adminRole: string;
};

export function WebhooksListClient({ webhooks, pagination, filters, adminRole }: Props) {
    const router = useRouter();
    const [, startTransition] = useTransition();
    const [replayingId, setReplayingId] = useState<string | null>(null);

    const isWriteAllowed = true;

    const updateFilters = useCallback(
        (updates: Record<string, string>) => {
            const params = new URLSearchParams();
            const current = { type: filters.type, status: filters.status, page: "1" };
            const merged = { ...current, ...updates };

            for (const [key, val] of Object.entries(merged)) {
                if (val) params.set(key, val);
            }

            startTransition(() => {
                router.push(`/admin/webhooks?${params.toString()}`);
            });
        },
        [filters, router]
    );

    const handleReplay = async (id: string) => {
        if (!confirm("Bu web hook'u tekrar tetiklemek istediğinize emin misiniz?")) return;
        setReplayingId(id);

        try {
            const res = await fetch(`/api/admin/webhooks/${id}/replay`, { method: "POST" });
            const data = await res.json();
            if (res.ok) {
                alert("Webhook başarıyla tekrar kuyruğa alındı (veya işlendi).");
                router.refresh();
            } else {
                alert(data.error || "Hata oluştu.");
            }
        } catch {
            alert("Bağlantı hatası.");
        }
        setReplayingId(null);
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-black tracking-tight">Stripe Webhooks</h1>
                    <p className="text-foreground/50 mt-1" suppressHydrationWarning>
                        Sisteme ulaşan olaylar ({pagination.total.toLocaleString("tr-TR")})
                    </p>
                </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3 items-center">
                <input
                    type="text"
                    placeholder="Event Type (örn: invoice.payment_succeeded)"
                    value={filters.type}
                    onChange={(e) => updateFilters({ type: e.target.value, page: "1" })}
                    className="flex-1 min-w-[240px] px-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />

                <select
                    value={filters.status}
                    onChange={(e) => updateFilters({ status: e.target.value, page: "1" })}
                    className="px-3 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm"
                >
                    <option value="">Tüm Durumlar</option>
                    <option value="pending">İşleniyor (Pending)</option>
                    <option value="processed">Başarılı (Processed)</option>
                    <option value="failed">Hatalı (Failed)</option>
                </select>
            </div>

            {/* Table */}
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border/20">
                                <th className="text-left p-4 font-bold text-foreground/60">Geliş Tarihi</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Tip</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Event ID</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Durum</th>
                                <th className="text-right p-4 font-bold text-foreground/60">Aksiyon</th>
                            </tr>
                        </thead>
                        <tbody>
                            {webhooks.map((w) => {
                                const isFailed = !w.processedAt && w.lastError;
                                const isProcessed = !!w.processedAt;
                                const isPending = !w.processedAt && !w.lastError;

                                return (
                                    <tr
                                        key={w.id}
                                        className="border-b border-border/10 hover:bg-foreground/[0.02] transition-colors"
                                    >
                                        <td className="p-4 text-xs text-foreground/50 min-w-[120px]" suppressHydrationWarning>
                                            {new Date(w.receivedAt).toLocaleString("tr-TR")}
                                        </td>
                                        <td className="p-4">
                                            <span className="text-xs font-bold px-2 py-1 bg-foreground/5 rounded font-mono break-all">
                                                {w.type}
                                            </span>
                                            {!w.livemode && (
                                                <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-500/10 text-orange-500 uppercase">
                                                    Test
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4 text-xs font-mono text-foreground/50">
                                            {w.eventId}
                                        </td>
                                        <td className="p-4">
                                            {isFailed ? (
                                                <div className="flex flex-col gap-1 text-red-500">
                                                    <span className="text-xs font-bold">Hatalı</span>
                                                    <span className="text-[10px] text-red-500/50 break-words max-w-xs">{w.lastError}</span>
                                                </div>
                                            ) : isProcessed ? (
                                                <div className="text-green-500 text-xs font-bold">
                                                    Başarılı
                                                    <span className="text-xs text-foreground/40 font-mono" suppressHydrationWarning>
                                                        {new Date(w.processedAt!).toLocaleString("tr-TR")}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-orange-500 text-xs font-bold">Bekliyor...</span>
                                            )}
                                        </td>
                                        <td className="p-4 text-right">
                                            {isWriteAllowed && (isFailed || isPending) && (
                                                <button
                                                    onClick={() => handleReplay(w.id)}
                                                    disabled={replayingId === w.id}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 transition-colors rounded disabled:opacity-50"
                                                >
                                                    <PlayCircle className="w-3.5 h-3.5" />
                                                    {replayingId === w.id ? "..." : "Replay"}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                            {webhooks.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-foreground/40">
                                        Webhook bulunamadı.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Pagination ... */}
            {pagination.totalPages > 1 && (
                <div className="flex items-center justify-between">
                    <p className="text-sm text-foreground/40">
                        Sayfa {pagination.page} / {pagination.totalPages}
                    </p>
                    <div className="flex gap-2">
                        <button
                            disabled={pagination.page <= 1}
                            onClick={() => updateFilters({ page: String(pagination.page - 1) })}
                            className="p-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 disabled:opacity-30 hover:bg-foreground/5 transition-colors"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                            disabled={pagination.page >= pagination.totalPages}
                            onClick={() => updateFilters({ page: String(pagination.page + 1) })}
                            className="p-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 disabled:opacity-30 hover:bg-foreground/5 transition-colors"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
