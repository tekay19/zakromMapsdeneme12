"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, PlayCircle } from "lucide-react";

import { AdminFlashMessage } from "@/components/admin/AdminFlashMessage";
import { AdminStepUpDialog } from "@/components/admin/AdminStepUpDialog";
import { hasAdminCapability } from "@/lib/admin/access";
import { adminMutationFetch, withAdminStepUp } from "@/lib/admin/client-fetch";
import { getAdminMutationError, isAdminStepUpErrorCode } from "@/lib/admin/client-step-up";
import { type AdminStepUpPayload } from "@/lib/admin/mutation-security";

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

type FlashMessage = {
  type: "success" | "error";
  text: string;
};

export function WebhooksListClient({ webhooks, pagination, filters, adminRole }: Props) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [message, setMessage] = useState<FlashMessage | null>(null);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [stepUpReplayId, setStepUpReplayId] = useState<string | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const isWriteAllowed = hasAdminCapability(adminRole, "replay_billing_webhooks");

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

  const handleReplay = useCallback((id: string) => {
    if (!confirm("Bu webhook kaydini tekrar tetiklemek istediginize emin misiniz?")) return;
    setMessage(null);
    setStepUpError(null);
    setStepUpReplayId(id);
  }, []);

  const submitReplay = useCallback(
    async (stepUp: AdminStepUpPayload) => {
      if (!stepUpReplayId) return;

      setStepUpBusy(true);
      setReplayingId(stepUpReplayId);
      setMessage(null);

      try {
        const res = await adminMutationFetch(`/api/admin/webhooks/${stepUpReplayId}/replay`, {
          method: "POST",
          json: withAdminStepUp(undefined, stepUp),
        });
        const data = await res.json().catch(() => null);

        if (res.ok) {
          setMessage({ type: "success", text: "Webhook basariyla tekrar isleme alindi." });
          setStepUpError(null);
          setStepUpReplayId(null);
          router.refresh();
        } else {
          const nextError = getAdminMutationError(data, "Webhook tekrar isleme alinamadi.");
          if (isAdminStepUpErrorCode((data as { code?: unknown } | null)?.code)) {
            setStepUpError(nextError);
          } else {
            setMessage({ type: "error", text: nextError });
            setStepUpReplayId(null);
          }
        }
      } catch {
        setMessage({ type: "error", text: "Baglanti hatasi." });
        setStepUpReplayId(null);
      } finally {
        setStepUpBusy(false);
        setReplayingId(null);
      }
    },
    [router, stepUpReplayId]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Stripe Webhooks</h1>
          <p className="mt-1 text-foreground/50" suppressHydrationWarning>
            Sisteme ulasan olaylar ({pagination.total.toLocaleString("tr-TR")})
          </p>
        </div>
      </div>

      <AdminFlashMessage message={message} />

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          placeholder="Event Type (orn: invoice.payment_succeeded)"
          value={filters.type}
          onChange={(event) => updateFilters({ type: event.target.value, page: "1" })}
          className="min-w-[240px] flex-1 rounded-xl border border-border/40 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-border/10 dark:bg-white/5"
        />

        <select
          value={filters.status}
          onChange={(event) => updateFilters({ status: event.target.value, page: "1" })}
          className="rounded-xl border border-border/40 bg-white px-3 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
        >
          <option value="">Tum Durumlar</option>
          <option value="pending">Isleniyor (Pending)</option>
          <option value="processed">Basarili (Processed)</option>
          <option value="failed">Hatali (Failed)</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/40 bg-white dark:border-border/10 dark:bg-white/5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/20">
                <th className="p-4 text-left font-bold text-foreground/60">Gelis Tarihi</th>
                <th className="p-4 text-left font-bold text-foreground/60">Tip</th>
                <th className="p-4 text-left font-bold text-foreground/60">Event ID</th>
                <th className="p-4 text-left font-bold text-foreground/60">Durum</th>
                <th className="p-4 text-right font-bold text-foreground/60">Aksiyon</th>
              </tr>
            </thead>
            <tbody>
              {webhooks.map((webhook) => {
                const isFailed = !webhook.processedAt && webhook.lastError;
                const isProcessed = Boolean(webhook.processedAt);
                const isPending = !webhook.processedAt && !webhook.lastError;

                return (
                  <tr key={webhook.id} className="border-b border-border/10 transition-colors hover:bg-foreground/[0.02]">
                    <td className="min-w-[120px] p-4 text-xs text-foreground/50" suppressHydrationWarning>
                      {new Date(webhook.receivedAt).toLocaleString("tr-TR")}
                    </td>
                    <td className="p-4">
                      <span className="break-all rounded bg-foreground/5 px-2 py-1 font-mono text-xs font-bold">
                        {webhook.type}
                      </span>
                      {!webhook.livemode && (
                        <span className="ml-2 rounded bg-orange-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-orange-500">
                          Test
                        </span>
                      )}
                    </td>
                    <td className="p-4 font-mono text-xs text-foreground/50">{webhook.eventId}</td>
                    <td className="p-4">
                      {isFailed ? (
                        <div className="flex max-w-xs flex-col gap-1 text-red-500">
                          <span className="text-xs font-bold">Hatali</span>
                          <span className="break-words text-[10px] text-red-500/50">{webhook.lastError}</span>
                        </div>
                      ) : isProcessed ? (
                        <div className="text-xs font-bold text-green-500">
                          Basarili
                          <span className="font-mono text-xs text-foreground/40" suppressHydrationWarning>
                            {new Date(webhook.processedAt!).toLocaleString("tr-TR")}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-orange-500">Bekliyor...</span>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      {isWriteAllowed && (isFailed || isPending) && (
                        <button
                          onClick={() => handleReplay(webhook.id)}
                          disabled={replayingId === webhook.id}
                          className="inline-flex items-center gap-1.5 rounded bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-600 transition-colors hover:bg-blue-500/20 disabled:opacity-50"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          {replayingId === webhook.id ? "..." : "Replay"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {webhooks.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-foreground/40">
                    Webhook bulunamadi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pagination.totalPages > 1 && (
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
      )}

      <AdminStepUpDialog
        open={stepUpReplayId !== null}
        busy={stepUpBusy}
        error={stepUpError}
        title="Webhook Replay"
        description="Webhook replay kritik bir mutasyondur. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin."
        onCancel={() => {
          setMessage(null);
          setStepUpError(null);
          setStepUpReplayId(null);
        }}
        onSubmit={submitReplay}
      />
    </div>
  );
}
