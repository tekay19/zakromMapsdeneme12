import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";

export default async function WebhooksPage() {
    try {
        await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    const webhooks = await prisma.stripeWebhookEvent.findMany({
        orderBy: { receivedAt: "desc" },
        take: 50,
        select: {
            id: true,
            eventId: true,
            type: true,
            livemode: true,
            receivedAt: true,
            processedAt: true,
            lastError: true,
        },
    });

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-black tracking-tight">Stripe Webhooks</h1>
                <p className="text-foreground/50 mt-1">Webhook olaylarini izle ve hatali olanlari yeniden oynat</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-border/20">
                            <th className="text-left p-4 font-bold text-foreground/60">Event ID</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Tip</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Durum</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Alinma</th>
                            <th className="text-left p-4 font-bold text-foreground/60">Hata</th>
                        </tr>
                    </thead>
                    <tbody>
                        {webhooks.map((wh) => {
                            const hasError = !!wh.lastError && !wh.processedAt;
                            const processed = !!wh.processedAt;
                            return (
                                <tr key={wh.id} className="border-b border-border/10 hover:bg-foreground/[0.02]">
                                    <td className="p-4 text-xs font-mono text-foreground/60 max-w-[200px] truncate">
                                        {wh.eventId}
                                    </td>
                                    <td className="p-4">
                                        <span className="text-xs font-bold px-2 py-1 rounded-lg bg-foreground/5">
                                            {wh.type}
                                        </span>
                                    </td>
                                    <td className="p-4">
                                        {processed ? (
                                            <span className="text-xs font-bold text-green-500">Islendi</span>
                                        ) : hasError ? (
                                            <span className="text-xs font-bold text-red-500">Hatali</span>
                                        ) : (
                                            <span className="text-xs font-bold text-yellow-500">Bekliyor</span>
                                        )}
                                    </td>
                                    <td className="p-4 text-xs text-foreground/50 whitespace-nowrap">
                                        {new Date(wh.receivedAt).toLocaleString("tr-TR")}
                                    </td>
                                    <td className="p-4 text-xs text-red-500/70 max-w-[300px] truncate">
                                        {wh.lastError || "—"}
                                    </td>
                                </tr>
                            );
                        })}
                        {webhooks.length === 0 && (
                            <tr>
                                <td colSpan={5} className="p-8 text-center text-foreground/40">
                                    Webhook olayi bulunamadi.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
