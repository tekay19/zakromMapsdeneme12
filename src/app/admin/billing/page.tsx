import Link from "next/link";
import { notFound } from "next/navigation";
import { RotateCcw, Webhook } from "lucide-react";

import { ActivityDetailGrid } from "@/components/admin/ActivityDetailGrid";
import { getCreditTransactionDetailItems, hasAdminRawData } from "@/lib/admin/activity-details";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  ADMIN_CREDIT_TRANSACTION_FILTER_TYPES,
  formatCreditTransactionType,
  resolveAdminCreditTransactionFilterValues,
} from "@/lib/billing/credit-transaction-types";
import { prisma } from "@/lib/prisma";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  try {
    await requireAdmin();
  } catch {
    notFound();
  }

  const params = await searchParams;
  const page = Math.max(1, parseInt((params.page as string) || "1", 10));
  const limit = 25;
  const type = (params.type as string) || "";

  const where: any = {};
  if (type) {
    const resolvedTypes = resolveAdminCreditTransactionFilterValues(type);
    if (resolvedTypes.length === 1) {
      where.type = resolvedTypes[0];
    } else if (resolvedTypes.length > 1) {
      where.type = { in: resolvedTypes };
    }
  }

  const [transactions, total, failedWebhooks] = await Promise.all([
    prisma.creditTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        amount: true,
        type: true,
        description: true,
        metadata: true,
        createdAt: true,
        user: { select: { id: true, email: true, name: true } },
      },
    }),
    prisma.creditTransaction.count({ where }),
    prisma.stripeWebhookEvent.count({
      where: { lastError: { not: null }, processedAt: null },
    }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Finans</h1>
          <p className="mt-1 text-foreground/50">Kredi hareketleri ve Stripe yonetimi</p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/admin/refunds"
            className="flex items-center gap-2 rounded-xl border border-border/40 bg-white px-4 py-2 text-sm font-bold transition-colors hover:bg-foreground/5 dark:bg-white/5"
          >
            <RotateCcw className="h-4 w-4" />
            Refunds
          </Link>
          <Link
            href="/admin/billing/webhooks"
            className="flex items-center gap-2 rounded-xl border border-border/40 bg-white px-4 py-2 text-sm font-bold transition-colors hover:bg-foreground/5 dark:bg-white/5"
          >
            <Webhook className="h-4 w-4" />
            Webhooklar
            {failedWebhooks > 0 ? (
              <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-xs text-white">
                {failedWebhooks}
              </span>
            ) : null}
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {["", ...ADMIN_CREDIT_TRANSACTION_FILTER_TYPES].map((filterValue) => (
          <Link
            key={filterValue}
            href={`/admin/billing${filterValue ? `?type=${filterValue}` : ""}`}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              type === filterValue
                ? "bg-red-500 text-white"
                : "bg-foreground/5 text-foreground/60 hover:text-foreground"
            }`}
          >
            {filterValue ? formatCreditTransactionType(filterValue) : "Tumunu Goster"}
          </Link>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/40 bg-white dark:border-border/10 dark:bg-white/5">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/20">
              <th className="p-4 text-left font-bold text-foreground/60">Tarih</th>
              <th className="p-4 text-left font-bold text-foreground/60">Kullanici</th>
              <th className="p-4 text-left font-bold text-foreground/60">Tip</th>
              <th className="p-4 text-left font-bold text-foreground/60">Aciklama</th>
              <th className="p-4 text-right font-bold text-foreground/60">Miktar</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((transaction) => {
              const detailItems = getCreditTransactionDetailItems(transaction);
              const hasDetails = detailItems.length > 0 || hasAdminRawData(transaction.metadata);

              return (
                <tr key={transaction.id} className="border-b border-border/10 align-top hover:bg-foreground/[0.02]">
                  <td className="whitespace-nowrap p-4 text-xs text-foreground/60">
                    {new Date(transaction.createdAt).toLocaleString("tr-TR")}
                  </td>
                  <td className="p-4 text-sm font-semibold">
                    <Link href={`/admin/users/${transaction.user.id}`} className="hover:underline">
                      {transaction.user.email || transaction.user.name || "-"}
                    </Link>
                  </td>
                  <td className="p-4">
                    <span className="rounded-lg bg-foreground/5 px-2 py-1 text-xs font-bold">
                      {formatCreditTransactionType(transaction.type)}
                    </span>
                  </td>
                  <td className="p-4">
                    <div className="space-y-2">
                      <div className="max-w-[360px] text-xs text-foreground/50">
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
                  <td
                    className={`p-4 text-right font-bold tabular-nums ${
                      transaction.amount >= 0 ? "text-green-500" : "text-red-500"
                    }`}
                  >
                    {transaction.amount >= 0 ? "+" : ""}
                    {transaction.amount}
                  </td>
                </tr>
              );
            })}
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-foreground/40">
                  Kredi hareketi bulunamadi.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-2">
          {page > 1 ? (
            <Link
              href={`/admin/billing?page=${page - 1}${type ? `&type=${type}` : ""}`}
              className="rounded-lg bg-foreground/5 px-3 py-1.5 text-sm hover:bg-foreground/10"
            >
              Onceki
            </Link>
          ) : null}
          <span className="text-sm text-foreground/40">
            {page} / {totalPages}
          </span>
          {page < totalPages ? (
            <Link
              href={`/admin/billing?page=${page + 1}${type ? `&type=${type}` : ""}`}
              className="rounded-lg bg-foreground/5 px-3 py-1.5 text-sm hover:bg-foreground/10"
            >
              Sonraki
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
