import { CreditTransaction } from "@prisma/client";
import { ArrowDownLeft, ArrowUpRight, Clock } from "lucide-react";
import { formatCreditTransactionType } from "@/lib/billing/credit-transaction-types";
import { cn } from "@/lib/utils";

interface UsageHistoryTableProps {
    transactions: CreditTransaction[];
}

export function UsageHistoryTable({ transactions }: UsageHistoryTableProps) {
    if (!transactions || transactions.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center p-8 bg-card rounded-2xl border border-border/10 text-center">
                <div className="w-12 h-12 bg-muted/30 rounded-full flex items-center justify-center mb-3">
                    <Clock className="w-6 h-6 text-foreground/50" />
                </div>
                <h4 className="text-foreground font-medium mb-1">No activity yet</h4>
                <p className="text-xs text-foreground/65">Your credit usage history will appear here.</p>
            </div>
        );
    }

    return (
        <div className="overflow-hidden rounded-2xl border border-border/10 bg-card">
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead>
                        <tr className="border-b border-border/10 bg-muted/20">
                            <th className="px-6 py-4 font-bold text-xs text-foreground/65 uppercase tracking-wider">Transaction Type</th>
                            <th className="px-6 py-4 font-bold text-xs text-foreground/65 uppercase tracking-wider text-right">Amount</th>
                            <th className="px-6 py-4 font-bold text-xs text-foreground/65 uppercase tracking-wider text-right">Date</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border/10">
                        {transactions.map((tx) => {
                            const isNegative = tx.amount < 0;
                            return (
                                <tr key={tx.id} className="hover:bg-muted/20 transition-colors group">
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <div
                                                className={cn(
                                                    "w-8 h-8 rounded-lg flex items-center justify-center border",
                                                    isNegative
                                                        ? "bg-red-500/10 border-red-500/20 text-red-400"
                                                        : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                                                )}
                                            >
                                                {isNegative ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                                            </div>
                                            <div>
                                                <div className="font-medium text-foreground group-hover:text-primary transition-colors">
                                                    {formatCreditTransactionType(tx.type)}
                                                </div>
                                                <div className="text-[10px] text-foreground/65 font-mono hidden sm:block">
                                                    ID: {tx.id.substring(0, 8)}...
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <div
                                            className={cn(
                                                "font-bold font-mono",
                                                isNegative ? "text-foreground/80" : "text-emerald-400"
                                            )}
                                        >
                                            {tx.amount > 0 ? "+" : ""}
                                            {tx.amount}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <div className="text-foreground/70 text-xs">
                                            {new Date(tx.createdAt).toLocaleString("en-US", {
                                                day: "numeric",
                                                month: "short",
                                                hour: "2-digit",
                                                minute: "2-digit",
                                            })}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
