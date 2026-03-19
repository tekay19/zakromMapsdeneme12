"use client";

import { useState, useCallback, useEffect } from "react";
import { RefreshCw, Activity, Layers } from "lucide-react";
import { adminReadFetch } from "@/lib/admin/client-fetch";

type QueueMetric = {
    name: string;
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    isPaused: boolean;
};

export function QueuesExplorerClient({ adminRole: _adminRole }: { adminRole: string }) {
    const [queues, setQueues] = useState<QueueMetric[]>([]);
    const [loading, setLoading] = useState(false);

    const fetchQueues = useCallback(async () => {
        setLoading(true);
        try {
            const data = await adminReadFetch<{ queues?: QueueMetric[] }>("/api/admin/queues", {
                fallbackMessage: "Kuyruk verisi yuklenemedi.",
            });
            setQueues(Array.isArray(data?.queues) ? data.queues : []);
        } catch {
            // fail silently
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchQueues();
        const interval = setInterval(fetchQueues, 15_000);
        return () => clearInterval(interval);
    }, [fetchQueues]);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-black tracking-tight">Kuyruk Yönetimi (BullMQ)</h1>
                    <p className="text-foreground/50 mt-1">
                        Arka plan görevlerinin (Worker) canlı durumu
                    </p>
                </div>
                <button
                    onClick={fetchQueues}
                    disabled={loading}
                    className="p-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 hover:bg-foreground/5 transition-colors disabled:opacity-50"
                >
                    <RefreshCw className={`w-5 h-5 text-foreground/60 ${loading ? "animate-spin" : ""}`} />
                </button>
            </div>

            {/* Table */}
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border/20">
                                <th className="text-left p-4 font-bold text-foreground/60">Kuyruk Adı</th>
                                <th className="text-center p-4 font-bold text-foreground/60">Durum</th>
                                <th className="text-right p-4 font-bold text-foreground/60">Bekleyen</th>
                                <th className="text-right p-4 font-bold text-foreground/60">Aktif</th>
                                <th className="text-right p-4 font-bold text-foreground/60">Hatalı</th>
                                <th className="text-right p-4 font-bold text-foreground/60 hidden sm:table-cell">Ertelenmiş</th>
                                <th className="text-right p-4 font-bold text-foreground/60 hidden md:table-cell">Tamamlanan</th>
                            </tr>
                        </thead>
                        <tbody>
                            {queues.map((q) => (
                                <tr
                                    key={q.name}
                                    className="border-b border-border/10 hover:bg-foreground/[0.02] transition-colors"
                                >
                                    <td className="p-4 text-xs font-mono font-bold text-foreground/80 flex items-center gap-2">
                                        <Layers className="w-4 h-4 text-blue-500" />
                                        {q.name}
                                    </td>
                                    <td className="p-4 text-center">
                                        {q.isPaused ? (
                                            <span className="text-[10px] font-bold px-2 py-1 bg-orange-500/10 text-orange-600 rounded uppercase">
                                                Durduruldu
                                            </span>
                                        ) : (
                                            <span className="text-[10px] font-bold px-2 py-1 bg-green-500/10 text-green-600 rounded uppercase">
                                                Çalışıyor
                                            </span>
                                        )}
                                    </td>
                                    <td className="p-4 text-right font-mono tabular-nums">
                                        {q.waiting > 0 ? (
                                            <span className="text-orange-500 font-bold">{q.waiting}</span>
                                        ) : (
                                            <span className="text-foreground/40">0</span>
                                        )}
                                    </td>
                                    <td className="p-4 text-right font-mono tabular-nums">
                                        {q.active > 0 ? (
                                            <span className="text-blue-500 font-bold flex items-center justify-end gap-1">
                                                <Activity className="w-3 h-3 animate-pulse" />
                                                {q.active}
                                            </span>
                                        ) : (
                                            <span className="text-foreground/40">0</span>
                                        )}
                                    </td>
                                    <td className="p-4 text-right font-mono tabular-nums">
                                        {q.failed > 0 ? (
                                            <span className="text-red-500 font-bold">{q.failed}</span>
                                        ) : (
                                            <span className="text-foreground/40">0</span>
                                        )}
                                    </td>
                                    <td className="p-4 text-right font-mono tabular-nums text-foreground/60 hidden sm:table-cell">
                                        {q.delayed}
                                    </td>
                                    <td className="p-4 text-right font-mono tabular-nums text-foreground/60 hidden md:table-cell" suppressHydrationWarning>
                                        {q.completed.toLocaleString("tr-TR")}
                                    </td>
                                </tr>
                            ))}
                            {queues.length === 0 && !loading && (
                                <tr>
                                    <td colSpan={7} className="p-8 text-center text-foreground/40">
                                        Kuyruk bulunamadı. Redis bağlantısını kontrol edin.
                                    </td>
                                </tr>
                            )}
                            {loading && queues.length === 0 && (
                                <tr>
                                    <td colSpan={7} className="p-8 text-center text-foreground/40">
                                        Yükleniyor...
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="text-xs text-foreground/40 flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                Otomatik olarak 15 saniyede bir güncellenir.
            </div>
        </div>
    );
}
