"use client";

import { useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Search, RefreshCw, Database } from "lucide-react";

type RedisKey = {
    key: string;
    type: string;
    ttlSeconds: number;
    sizeBytes: number;
    preview: string;
};

export function CacheExplorerClient({ adminRole }: { adminRole: string }) {
    const router = useRouter();
    const [keys, setKeys] = useState<RedisKey[]>([]);
    const [pattern, setPattern] = useState("*");
    const [loading, setLoading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const isWriteAllowed = true;

    const fetchKeys = useCallback(async (searchPattern = "*") => {
        setLoading(true);
        try {
            const res = await fetch(`/api/admin/cache?pattern=${encodeURIComponent(searchPattern)}`);
            if (res.ok) {
                const data = await res.json();
                setKeys(data.keys || []);
            }
        } catch {
            // silent fail
        }
        setLoading(false);
    }, []);

    useEffect(() => {
        fetchKeys();
    }, [fetchKeys]);

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        fetchKeys(pattern);
    };

    const handleDelete = async (key: string) => {
        if (!confirm(`Tüm "${key}" önbelleği kalıcı olarak silinecek. Emin misiniz?`)) return;

        setDeletingId(key);
        try {
            const res = await fetch(`/api/admin/cache?key=${encodeURIComponent(key)}`, {
                method: "DELETE",
            });
            if (res.ok) {
                setKeys((prev) => prev.filter((k) => k.key !== key));
            } else {
                const err = await res.json();
                alert(err.error || "Silme işlemi başarsız.");
            }
        } catch {
            alert("Bağlantı hatası.");
        }
        setDeletingId(null);
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-black tracking-tight">Cache Explorer</h1>
                    <p className="text-foreground/50 mt-1">
                        Redis üzerindeki önbellek anahtarları ve idare paneli
                    </p>
                </div>
            </div>

            {/* Filters */}
            <div className="flex gap-3 items-center">
                <form onSubmit={handleSearch} className="flex-1 min-w-[240px] max-w-md">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                        <input
                            type="text"
                            placeholder="Arama pattern'i girin (Örn: cache:sehir*)"
                            value={pattern}
                            onChange={(e) => setPattern(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 font-mono"
                        />
                    </div>
                </form>
                <button
                    onClick={() => fetchKeys(pattern)}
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
                                <th className="text-left p-4 font-bold text-foreground/60">Anahtar (Key)</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Tip</th>
                                <th className="text-left p-4 font-bold text-foreground/60">TTL</th>
                                <th className="text-left p-4 font-bold text-foreground/60 lg:table-cell hidden">Önizleme / Boyut</th>
                                <th className="text-right p-4 font-bold text-foreground/60">Aksiyon</th>
                            </tr>
                        </thead>
                        <tbody>
                            {keys.map((k) => (
                                <tr
                                    key={k.key}
                                    className="border-b border-border/10 hover:bg-foreground/[0.02] transition-colors"
                                >
                                    <td className="p-4 text-xs font-mono font-bold text-foreground/80 break-all max-w-md">
                                        {k.key}
                                    </td>
                                    <td className="p-4">
                                        <span className="text-xs font-bold px-2 py-1 bg-foreground/5 rounded uppercase">
                                            {k.type}
                                        </span>
                                    </td>
                                    <td className="p-4 text-xs">
                                        {k.ttlSeconds < 0 ? (
                                            <span className="text-foreground/40">Kalıcı</span>
                                        ) : (
                                            <span suppressHydrationWarning>
                                                {k.ttlSeconds > 3600
                                                    ? `${(k.ttlSeconds / 3600).toFixed(1)} Saat`
                                                    : `${k.ttlSeconds} Sn`}
                                            </span>
                                        )}
                                    </td>
                                    <td className="p-4 text-xs text-foreground/50 max-w-xs truncate lg:table-cell hidden">
                                        {k.type === "string" ? k.preview : `${k.sizeBytes} fields`}
                                        {k.type === "string" && k.sizeBytes > 0 && ` (${(k.sizeBytes / 1024).toFixed(1)} KB)`}
                                    </td>
                                    <td className="p-4 text-right">
                                        {isWriteAllowed && (
                                            <button
                                                onClick={() => handleDelete(k.key)}
                                                disabled={deletingId === k.key}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-red-500/10 text-red-600 hover:bg-red-500/20 transition-colors rounded disabled:opacity-50"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                Sil (Flush)
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                            {keys.length === 0 && !loading && (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-foreground/40">
                                        Belirtilen pattern'a uygun eşleşme bulunamadı.
                                    </td>
                                </tr>
                            )}
                            {loading && keys.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-foreground/40">
                                        Yükleniyor...
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
