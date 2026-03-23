import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
    ADMIN_CREDIT_TRANSACTION_FILTER_TYPES,
    formatCreditTransactionType,
    resolveAdminCreditTransactionFilterValues,
} from "@/lib/billing/credit-transaction-types";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Webhook, RotateCcw } from "lucide-react";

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
                user: { select: { email: true, name: true } },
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
                    <p className="text-foreground/50 mt-1">Kredi hareketleri ve Stripe yonetimi</p>
                </div>
                <div className="flex gap-3">
                    <Link
                        href="/admin/refunds"
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 text-sm font-bold hover:bg-foreground/5 transition-colors"
                    >
                        <RotateCcw className="w-4 h-4" />
                        Refunds
                    </Link>
                    <Link
                        href="/admin/billing/webhooks"
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 text-sm font-bold hover:bg-foreground/5 transition-colors"
                    >
                        <Webhook className="w-4 h-4" />
                        Webhooklar
                        {failedWebhooks > 0 && (
                            <span className="text-xs bg-red-500 text-white px-1.5 py-0.5 rounded-full">
                                {failedWebhooks}
                            </span>
                        )}
                    </Link>
                </div>
            </div>

            {/* Type Filter */}
            <div className="flex gap-2 flex-wrap">
                {["", ...ADMIN_CREDIT_TRANSACTION_FILTER_TYPES].map((t) => (
                    <Link
                        key={t}
                        href={`/admin/billing${t ? `?type=${t}` : ""}`}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                            type === t
                                ? "bg-red-500 text-white"
                                : "bg-foreground/5 text-foreground/60 hover:text-foreground"
                        }`}
                    >
                        {t ? formatCreditTransactionType(t) : "Tumunu Goster"}
                    </Link>
                ))}
            </div>

            {/* Transactions Table */}
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-border/20">
                            <th className="text-left p-4 font-bold text-foreground/60">Tarih</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Kullanici</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Tip</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Aciklama</th>
                            <th className="text-right p-4 font-bold text-foreground/60">Miktar</th>
                        </tr>
                    </thead>
                    <tbody>
                        {transactions.map((t) => (
                            <tr key={t.id} className="border-b border-border/10 hover:bg-foreground/[0.02]">
                                <td className="p-4 text-xs text-foreground/60 whitespace-nowrap">
                                    {new Date(t.createdAt).toLocaleString("tr-TR")}
                                </td>
                                <td className="p-4 text-sm font-semibold">
                                    {t.user.email || t.user.name || "—"}
                                </td>
                                <td className="p-4">
                                    <span className="text-xs font-bold px-2 py-1 rounded-lg bg-foreground/5">
                                        {formatCreditTransactionType(t.type)}
                                    </span>
                                </td>
                                <td className="p-4 text-xs text-foreground/50 max-w-[300px] truncate">
                                    {t.description || "—"}
                                </td>
                                <td className={`p-4 text-right font-bold tabular-nums ${t.amount >= 0 ? "text-green-500" : "text-red-500"}`}>
                                    {t.amount >= 0 ? "+" : ""}{t.amount}
                                </td>
                            </tr>
                        ))}
                        {transactions.length === 0 && (
                            <tr>
                                <td colSpan={5} className="p-8 text-center text-foreground/40">
                                    Kredi hareketi bulunamadi.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2">
                    {page > 1 && (
                        <Link
                            href={`/admin/billing?page=${page - 1}${type ? `&type=${type}` : ""}`}
                            className="px-3 py-1.5 rounded-lg text-sm bg-foreground/5 hover:bg-foreground/10"
                        >
                            Onceki
                        </Link>
                    )}
                    <span className="text-sm text-foreground/40">
                        {page} / {totalPages}
                    </span>
                    {page < totalPages && (
                        <Link
                            href={`/admin/billing?page=${page + 1}${type ? `&type=${type}` : ""}`}
                            className="px-3 py-1.5 rounded-lg text-sm bg-foreground/5 hover:bg-foreground/10"
                        >
                            Sonraki
                        </Link>
                    )}
                </div>
            )}
        </div>
    );
}
