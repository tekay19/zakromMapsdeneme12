"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";

import { ActivityDetailGrid } from "@/components/admin/ActivityDetailGrid";
import { getCreditTransactionDetailItems, hasAdminRawData } from "@/lib/admin/activity-details";
import {
  ADMIN_CREDIT_TRANSACTION_FILTER_TYPES,
  formatCreditTransactionType,
} from "@/lib/billing/credit-transaction-types";

type Transaction = {
  id: string;
  amount: number;
  type: string;
  description: string | null;
  metadata: unknown;
  createdAt: string;
  user: { id: string; email: string | null; name: string | null };
};

type Props = {
  transactions: Transaction[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  filters: { search: string; type: string };
  adminRole: string;
};

export function CreditsListClient({ transactions, pagination, filters }: Props) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(filters.search);
  const [, startTransition] = useTransition();

  const updateFilters = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams();
      const merged = { search: filters.search, type: filters.type, page: "1", ...updates };

      for (const [key, value] of Object.entries(merged)) {
        if (value) params.set(key, value);
      }

      startTransition(() => {
        router.push(`/admin/credits?${params.toString()}`);
      });
    },
    [filters.search, filters.type, router]
  );

  const handleSearch = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      updateFilters({ search: searchInput, page: "1" });
    },
    [searchInput, updateFilters]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Kredi Hareketleri</h1>
          <p className="mt-1 text-foreground/50">
            Sistem genelindeki tum bakiye degisiklikleri ({pagination.total.toLocaleString("tr-TR")} kayit)
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <form onSubmit={handleSearch} className="min-w-[240px] max-w-md flex-1">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
            <input
              type="text"
              placeholder="E-posta veya aciklama ara..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="w-full rounded-xl border border-border/40 bg-white py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-border/10 dark:bg-white/5"
            />
          </div>
        </form>

        <select
          value={filters.type}
          onChange={(event) => updateFilters({ type: event.target.value, page: "1" })}
          className="rounded-xl border border-border/40 bg-white px-3 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
        >
          <option value="">Tum Tipler</option>
          {ADMIN_CREDIT_TRANSACTION_FILTER_TYPES.map((type) => (
            <option key={type} value={type}>
              {formatCreditTransactionType(type)}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/40 bg-white dark:border-border/10 dark:bg-white/5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/20">
                <th className="p-4 text-left font-bold text-foreground/60">Tarih</th>
                <th className="p-4 text-left font-bold text-foreground/60">Kullanici</th>
                <th className="p-4 text-left font-bold text-foreground/60">Islem Tipi</th>
                <th className="p-4 text-left font-bold text-foreground/60">Aciklama</th>
                <th className="p-4 text-right font-bold text-foreground/60">Tutar</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((transaction) => {
                const detailItems = getCreditTransactionDetailItems(transaction);
                const hasDetails = detailItems.length > 0 || hasAdminRawData(transaction.metadata);

                return (
                  <tr
                    key={transaction.id}
                    className="border-b border-border/10 align-top transition-colors hover:bg-foreground/[0.02]"
                  >
                    <td className="whitespace-nowrap p-4 text-xs text-foreground/40" suppressHydrationWarning>
                      {new Date(transaction.createdAt).toLocaleString("tr-TR")}
                    </td>
                    <td className="p-4">
                      <button
                        type="button"
                        className="font-medium hover:underline"
                        onClick={() => router.push(`/admin/users/${transaction.user.id}`)}
                      >
                        {transaction.user.email || transaction.user.name || "-"}
                      </button>
                    </td>
                    <td className="p-4">
                      <span className="rounded bg-foreground/5 px-2 py-1 font-mono text-xs font-bold">
                        {formatCreditTransactionType(transaction.type)}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="space-y-2">
                        <div className="max-w-sm text-xs text-foreground/70">
                          {transaction.description || "-"}
                        </div>
                        {hasDetails ? (
                          <details className="rounded-xl border border-border/20 bg-foreground/[0.02] p-3">
                            <summary className="cursor-pointer list-none text-[11px] font-bold uppercase tracking-[0.16em] text-foreground/55">
                              Islem detaylari
                            </summary>
                            <div className="mt-3">
                              <ActivityDetailGrid
                                items={detailItems}
                                rawData={transaction.metadata}
                                rawLabel="Transaction metadata"
                              />
                            </div>
                          </details>
                        ) : null}
                      </div>
                    </td>
                    <td className="p-4 text-right font-bold tabular-nums">
                      <span className={transaction.amount >= 0 ? "text-green-500" : "text-red-500"}>
                        {transaction.amount >= 0 ? "+" : ""}
                        {transaction.amount}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-foreground/40">
                    Islem bulunamadi.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between">
          <p className="text-sm text-foreground/40">
            Sayfa {pagination.page} / {pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <button
              disabled={pagination.page <= 1}
              onClick={() => updateFilters({ page: String(pagination.page - 1) })}
              className="rounded-xl border border-border/40 bg-white p-2 transition-colors hover:bg-foreground/5 disabled:opacity-30 dark:border-border/10 dark:bg-white/5"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => updateFilters({ page: String(pagination.page + 1) })}
              className="rounded-xl border border-border/40 bg-white p-2 transition-colors hover:bg-foreground/5 disabled:opacity-30 dark:border-border/10 dark:bg-white/5"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
