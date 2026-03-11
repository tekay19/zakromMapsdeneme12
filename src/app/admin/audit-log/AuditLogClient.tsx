"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState, useCallback, useTransition } from "react";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";

type AuditEntry = {
    id: string;
    action: string;
    ip: string | null;
    userAgent: string | null;
    route: string | null;
    metadata: any;
    createdAt: string;
    user: { email: string | null; name: string | null } | null;
};

type Props = {
    logs: AuditEntry[];
    pagination: { page: number; limit: number; total: number; totalPages: number };
    filters: { action: string; search: string };
};

export function AuditLogClient({ logs, pagination, filters }: Props) {
    const router = useRouter();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [actionInput, setActionInput] = useState(filters.action);
    const [isPending, startTransition] = useTransition();
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const updateFilters = useCallback(
        (updates: Record<string, string>) => {
            const params = new URLSearchParams();
            const current = { search: filters.search, action: filters.action, page: "1" };
            const merged = { ...current, ...updates };
            for (const [key, val] of Object.entries(merged)) {
                if (val) params.set(key, val);
            }
            startTransition(() => {
                router.push(`/admin/audit-log?${params.toString()}`);
            });
        },
        [filters, router]
    );

    const handleSearch = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault();
            updateFilters({ search: searchInput, action: actionInput, page: "1" });
        },
        [searchInput, actionInput, updateFilters]
    );

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-black tracking-tight">Audit Log</h1>
                <p className="text-sm text-foreground/50" suppressHydrationWarning>
                    {pagination.total.toLocaleString("tr-TR")} kayıt
                </p>
            </div>

            {/* Filters */}
            <form onSubmit={handleSearch} className="flex flex-wrap gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/40" />
                    <input
                        type="text"
                        placeholder="E-posta ile filtrele..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30"
                    />
                </div>
                <input
                    type="text"
                    placeholder="Action filtresi..."
                    value={actionInput}
                    onChange={(e) => setActionInput(e.target.value)}
                    className="px-4 py-2.5 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 text-sm w-48"
                />
                <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-red-500 text-white text-sm font-bold hover:bg-red-600 transition-colors"
                >
                    Filtrele
                </button>
            </form>

            {/* Log Table */}
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border/20">
                                <th className="text-left p-4 font-bold text-foreground/60">Zaman</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Kullanıcı</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Action</th>
                                <th className="text-left p-4 font-bold text-foreground/60">IP</th>
                                <th className="text-left p-4 font-bold text-foreground/60">Route</th>
                            </tr>
                        </thead>
                        <tbody>
                            {logs.map((log) => (
                                <Fragment key={log.id}>
                                    <tr
                                        onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                                        className="border-b border-border/10 hover:bg-foreground/[0.02] transition-colors cursor-pointer"
                                    >
                                        <td className="p-4 text-xs text-foreground/50 min-w-[120px]" suppressHydrationWarning>
                                            {new Date(log.createdAt).toLocaleString("tr-TR")}
                                        </td>
                                        <td className="p-4 text-sm font-semibold">
                                            {log.user?.email || "Sistem"}
                                        </td>
                                        <td className="p-4">
                                            <span className="text-xs font-bold px-2 py-1 rounded-lg bg-foreground/5">
                                                {log.action}
                                            </span>
                                        </td>
                                        <td className="p-4 text-xs font-mono text-foreground/50">
                                            {log.ip || "—"}
                                        </td>
                                        <td className="p-4 text-xs text-foreground/40 truncate max-w-[200px]">
                                            {log.route || "—"}
                                        </td>
                                    </tr>
                                    {expandedId === log.id && log.metadata && (
                                        <tr>
                                            <td colSpan={5} className="p-4 bg-foreground/[0.02]">
                                                <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap text-foreground/60">
                                                    {JSON.stringify(log.metadata, null, 2)}
                                                </pre>
                                            </td>
                                        </tr>
                                    )}
                                </Fragment>
                            ))}
                            {logs.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-foreground/40">
                                        Kayıt bulunamadı.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Pagination */}
            {pagination.totalPages > 1 && (
                <div className="flex items-center justify-between">
                    <p className="text-sm text-foreground/40">
                        Sayfa {pagination.page} / {pagination.totalPages}
                    </p>
                    <div className="flex gap-2">
                        <button
                            disabled={pagination.page <= 1}
                            onClick={() => updateFilters({ page: String(pagination.page - 1) })}
                            className="p-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 disabled:opacity-30 hover:bg-foreground/5"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                            disabled={pagination.page >= pagination.totalPages}
                            onClick={() => updateFilters({ page: String(pagination.page + 1) })}
                            className="p-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 disabled:opacity-30 hover:bg-foreground/5"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
