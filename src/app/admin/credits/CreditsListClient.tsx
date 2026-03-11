"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";

type Transaction = {
    id: string;
    amount: number;
    type: string;
    description: string | null;
    createdAt: string;
    user: { id: string; email: string | null; name: string | null };
};

type Props = {
    transactions: Transaction[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
    filters: { search: string; type: string };
    adminRole: string;
};

export function CreditsListClient({ transactions, pagination, filters, adminRole }: Props) {
    const router = useRouter();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [, startTransition] = useTransition();

    const updateFilters = useCallback(
        (updates: Record<string, string>) => {
            const params = new URLSearchParams();
            const current = { search: filters.search, type: filters.type, page: "1" };
            const merged = { ...current, ...updates };

            for (const [key, val] of Object.entries(merged)) {
                if (val) params.set(key, val);
            }

            startTransition(() => {
                router.push(`/admin/credits?${params.toString()}`);
            });
        },
        [filters, router]
    );

    const handleSearch = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault();
            updateFilters({ search: searchInput, page: "1" });
        },
        [searchInput, updateFilters]
    );

    const maskEmail = (email: string | null) => {
        if (!email) return "—";
        return email;
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-black tracking-tight">Kredi Hareketleri</h1>
                    <p className="text-foreground/50 mt-1">
                        Sistem genelindeki tüm bakiye değişiklikleri ({pagination.total.toLocaleString("tr-TR")} kayıt)
                    </p>
                </div>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3 items-center">
                <form onSubmit={handleSearch} className="flex-1 min-w-[240px] max-w-md">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                        <input
                            type="text"
                            placeholder="E-posta veya açıklama ara..."
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                    </div>
                </form>

                <select
                    value={filters.type}
                    onChange={(e) => updateFilters({ type: e.target.value, page: "1" })}
                    className="px-3 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm"
                >
                    <option value="">Tüm Tipler</option>
                    <option value="SEARCH">SEARCH</option>
                    <option value="DEEP_SEARCH">DEEP_SEARCH</option>
                    <option value="EXPORT">EXPORT</option>
                    <option value="PAGE_LOAD">PAGE_LOAD</option>
                    <option value="TOPUP">TOPUP</option>
                    <option value="BONUS">BONUS</option>
                    <option value="ADMIN_ADJUSTMENT">ADMIN_ADJUSTMENT</option>
                </select>
            </div>

            {/* Table */}
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border/20">
                                <th className="text-left p-4 font-bold text-foreground/60">Tarih</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Kullanıcı</th>
                                <th className="text-left p-4 font-bold text-foreground/60">İşlem Tipi</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Açıklama</th>
                                <th className="text-right p-4 font-bold text-foreground/60">Tutar</th>
                            </tr>
                        </thead>
                        <tbody>
                            {transactions.map((t) => (
                                <tr
                                    key={t.id}
                                    className="border-b border-border/10 hover:bg-foreground/[0.02] transition-colors"
                                >
                                    <td className="p-4 text-xs text-foreground/40 whitespace-nowrap" suppressHydrationWarning>
                                        {new Date(t.createdAt).toLocaleString("tr-TR")}
                                    </td>
                                    <td className="p-4">
                                        <div
                                            className="font-medium hover:underline cursor-pointer"
                                            onClick={() => router.push(`/admin/users/${t.user.id}`)}
                                        >
                                            {maskEmail(t.user.email)}
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <span className="text-xs font-bold px-2 py-1 bg-foreground/5 rounded font-mono">
                                            {t.type}
                                        </span>
                                    </td>
                                    <td className="p-4 text-xs text-foreground/70 max-w-sm truncate">
                                        {t.description || "—"}
                                    </td>
                                    <td className="p-4 text-right font-bold tabular-nums">
                                        <span className={t.amount >= 0 ? "text-green-500" : "text-red-500"}>
                                            {t.amount >= 0 ? "+" : ""}{t.amount}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                            {transactions.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-foreground/40">
                                        İşlem bulunamadı.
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
