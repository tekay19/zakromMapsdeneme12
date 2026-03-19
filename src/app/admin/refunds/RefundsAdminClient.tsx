"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { CheckCircle2, RotateCcw, Search, ShieldAlert, WalletCards, XCircle } from "lucide-react";

import { AdminFlashMessage } from "@/components/admin/AdminFlashMessage";
import { AdminStepUpDialog } from "@/components/admin/AdminStepUpDialog";
import { useRemoteVersionSync } from "@/hooks/use-remote-version-sync";
import { adminMutationFetch, withAdminStepUp } from "@/lib/admin/client-fetch";
import { getAdminMutationError, isAdminStepUpErrorCode } from "@/lib/admin/client-step-up";
import { hasAdminCapability } from "@/lib/admin/access";
import { type AdminStepUpPayload } from "@/lib/admin/mutation-security";
import { redirectForAdminSyncError } from "@/lib/panel-sync";

type RefundRequestRecord = {
  id: string;
  status: string;
  processingMode: string;
  requestedAmount: number;
  reason: string;
  adminDecisionNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  completedAt: string | null;
  user: { id: string; email: string | null; name: string | null };
  reviewedBy: { id: string; email: string | null; name: string | null } | null;
  paymentRecord: {
    id: string;
    kind: string;
    currency: string;
    amountCaptured: number;
    amountRefunded: number;
    stripeCheckoutSessionId: string | null;
    stripeInvoiceId: string | null;
  };
  refundRecords: Array<{
    id: string;
    status: string;
    providerStatus: string | null;
    amount: number;
    lastError: string | null;
    createdAt: string;
  }>;
};

type RefundRecord = {
  id: string;
  status: string;
  providerStatus: string | null;
  amount: number;
  currency: string;
  reason: string | null;
  lastError: string | null;
  createdAt: string;
  paymentRecord: {
    id: string;
    kind: string;
    user: { email: string | null; name: string | null };
  };
  refundRequest: { id: string; status: string } | null;
};

type PaymentRecord = {
  id: string;
  kind: string;
  status: string;
  currency: string;
  amountCaptured: number;
  amountRefunded: number;
  remainingAmount: number;
  createdAt: string;
  user: { id: string; email: string | null; name: string | null };
};

type PendingAction =
  | { type: "approve"; refundRequestId: string; note: string }
  | { type: "reject"; refundRequestId: string; note: string }
  | { type: "create"; refundRequestId?: string; paymentRecordId?: string; reason: string; amount: number; idempotencyKey: string };

type FlashMessage = {
  type: "success" | "error";
  text: string;
};

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: String(currency || "usd").toUpperCase(),
  }).format((amount || 0) / 100);
}

function statusTone(status: string) {
  switch (status) {
    case "COMPLETED":
    case "SUCCEEDED":
    case "APPROVED":
      return "text-emerald-400 bg-emerald-500/10";
    case "FAILED":
    case "REJECTED":
    case "CANCELED":
      return "text-red-400 bg-red-500/10";
    case "PROCESSING":
    case "PENDING":
    default:
      return "text-yellow-300 bg-yellow-500/10";
  }
}

export function RefundsAdminClient({
  adminRole,
  filters,
  refundRequests,
  refundRecords,
  paymentRecords,
}: {
  adminRole: string;
  filters: { status: string; search: string };
  refundRequests: RefundRequestRecord[];
  refundRecords: RefundRecord[];
  paymentRecords: PaymentRecord[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.search);
  const [status, setStatus] = useState(filters.status);
  const [message, setMessage] = useState<FlashMessage | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const canManageRefunds = hasAdminCapability(adminRole, "manage_refunds");

  useRemoteVersionSync({
    endpoint: "/api/admin/refunds/sync",
    onVersionChange: () => {
      startTransition(() => {
        router.refresh();
      });
    },
    onErrorStatus: ({ status, code }) => {
      redirectForAdminSyncError(status, code);
    },
  });

  const actionablePayments = useMemo(
    () => paymentRecords.filter((paymentRecord) => paymentRecord.remainingAmount > 0),
    [paymentRecords]
  );

  const refreshWithFilters = useCallback(
    (next: { status?: string; search?: string }) => {
      const params = new URLSearchParams();
      const merged = {
        status,
        search,
        ...next,
      };

      if (merged.status) params.set("status", merged.status);
      if (merged.search) params.set("search", merged.search);

      startTransition(() => {
        router.push(`/admin/refunds${params.toString() ? `?${params.toString()}` : ""}`);
      });
    },
    [router, search, startTransition, status]
  );

  const startApprove = useCallback((refundRequest: RefundRequestRecord) => {
    const note = window.prompt("Onay notu (istege bagli):", refundRequest.adminDecisionNote || "") ?? "";
    setMessage(null);
    setStepUpError(null);
    setPendingAction({
      type: "approve",
      refundRequestId: refundRequest.id,
      note,
    });
  }, []);

  const startReject = useCallback((refundRequest: RefundRequestRecord) => {
    const note = window.prompt("Red nedeni:", refundRequest.adminDecisionNote || "");
    if (!note) return;
    setMessage(null);
    setStepUpError(null);
    setPendingAction({
      type: "reject",
      refundRequestId: refundRequest.id,
      note,
    });
  }, []);

  const startManualCreateFromRequest = useCallback((refundRequest: RefundRequestRecord) => {
    const reason = window.prompt("Refund nedeni:", refundRequest.reason) ?? refundRequest.reason;
    if (!reason.trim()) return;
    const amountInput =
      window.prompt("Refund tutari (kurus/cents). Bos birakilirsa talep tutari kullanilir.", String(refundRequest.requestedAmount)) ??
      String(refundRequest.requestedAmount);
    const parsedAmount = Number(amountInput || refundRequest.requestedAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;
    setMessage(null);
    setStepUpError(null);
    setPendingAction({
      type: "create",
      refundRequestId: refundRequest.id,
      reason: reason.trim(),
      amount: Math.floor(parsedAmount),
      idempotencyKey: globalThis.crypto?.randomUUID?.() || `refund_${Date.now()}`,
    });
  }, []);

  const startManualCreateFromPayment = useCallback((paymentRecord: PaymentRecord) => {
    const reason = window.prompt("Manual refund nedeni:", "Admin manual refund");
    if (!reason) return;
    const amountInput =
      window.prompt("Refund tutari (kurus/cents). Bos birakilirsa kalan tutar kullanilir.", String(paymentRecord.remainingAmount)) ??
      String(paymentRecord.remainingAmount);
    const parsedAmount = Number(amountInput || paymentRecord.remainingAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return;
    setMessage(null);
    setStepUpError(null);
    setPendingAction({
      type: "create",
      paymentRecordId: paymentRecord.id,
      reason: reason.trim(),
      amount: Math.floor(parsedAmount),
      idempotencyKey: globalThis.crypto?.randomUUID?.() || `refund_${Date.now()}`,
    });
  }, []);

  const submitAction = useCallback(
    async (stepUp: AdminStepUpPayload) => {
      if (!pendingAction) return;

      setStepUpBusy(true);
      setMessage(null);

      try {
        let response: Response;
        if (pendingAction.type === "approve") {
          response = await adminMutationFetch(`/api/admin/refunds/${pendingAction.refundRequestId}/approve`, {
            method: "POST",
            json: withAdminStepUp({ note: pendingAction.note }, stepUp),
          });
        } else if (pendingAction.type === "reject") {
          response = await adminMutationFetch(`/api/admin/refunds/${pendingAction.refundRequestId}/reject`, {
            method: "POST",
            json: withAdminStepUp({ note: pendingAction.note }, stepUp),
          });
        } else {
          response = await adminMutationFetch("/api/admin/refunds/create", {
            method: "POST",
            json: withAdminStepUp(
              {
                refundRequestId: pendingAction.refundRequestId,
                paymentRecordId: pendingAction.paymentRecordId,
                reason: pendingAction.reason,
                amount: pendingAction.amount,
                idempotencyKey: pendingAction.idempotencyKey,
              },
              stepUp
            ),
          });
        }

        const data = await response.json().catch(() => null);
        if (!response.ok) {
          const nextError = getAdminMutationError(data, "Refund islemi basarisiz.");
          if (isAdminStepUpErrorCode((data as { code?: unknown } | null)?.code)) {
            setStepUpError(nextError);
            return;
          }

          setMessage({ type: "error", text: nextError });
          setPendingAction(null);
          return;
        }

        const successText =
          pendingAction.type === "approve"
            ? "Refund talebi onaylandi."
            : pendingAction.type === "reject"
              ? "Refund talebi reddedildi."
              : "Refund islemi baslatildi.";

        setPendingAction(null);
        setStepUpError(null);
        setMessage({ type: "success", text: successText });
        router.refresh();
      } catch {
        setMessage({ type: "error", text: "Baglanti hatasi." });
        setPendingAction(null);
      } finally {
        setStepUpBusy(false);
      }
    },
    [pendingAction, router]
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Refund Yonetimi</h1>
          <p className="mt-1 text-foreground/50">
            Kullanici talepleri, Stripe refund kayitlari ve manual refund akislari
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative min-w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  refreshWithFilters({ search: search.trim() });
                }
              }}
              placeholder="E-posta, talep ID veya Stripe referansi"
              className="w-full rounded-xl border border-border/40 bg-white px-10 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
            />
          </div>

          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              refreshWithFilters({ status: event.target.value });
            }}
            className="rounded-xl border border-border/40 bg-white px-3 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
          >
            <option value="">Tum Durumlar</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="PROCESSING">Processing</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
          </select>

          <button
            type="button"
            onClick={() => refreshWithFilters({ search: search.trim(), status })}
            className="rounded-xl bg-red-500 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-600"
          >
            Filtrele
          </button>
        </div>
      </div>

      <AdminFlashMessage message={message} />

      <div className="grid gap-6 xl:grid-cols-[1.8fr,1fr]">
        <section className="overflow-hidden rounded-2xl border border-border/40 bg-white dark:border-border/10 dark:bg-white/5">
          <div className="flex items-center gap-2 border-b border-border/20 px-5 py-4">
            <ShieldAlert className="h-4 w-4 text-red-400" />
            <h2 className="text-sm font-black uppercase tracking-[0.18em] text-foreground/60">Refund Talepleri</h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/10">
                  <th className="p-4 text-left font-bold text-foreground/60">Tarih</th>
                  <th className="p-4 text-left font-bold text-foreground/60">Kullanici</th>
                  <th className="p-4 text-left font-bold text-foreground/60">Durum</th>
                  <th className="p-4 text-left font-bold text-foreground/60">Tutar</th>
                  <th className="p-4 text-left font-bold text-foreground/60">Neden</th>
                  <th className="p-4 text-right font-bold text-foreground/60">Aksiyon</th>
                </tr>
              </thead>
              <tbody>
                {refundRequests.map((refundRequest) => {
                  const latestRefund = refundRequest.refundRecords[0] || null;
                  const canCreateFromRequest =
                    canManageRefunds &&
                    (refundRequest.status === "APPROVED" || refundRequest.processingMode === "AUTO_PROCESS_ELIGIBLE") &&
                    !refundRequest.refundRecords.some((refundRecord) => refundRecord.status === "SUCCEEDED");

                  return (
                    <tr key={refundRequest.id} className="border-b border-border/10 align-top">
                      <td className="p-4 text-xs text-foreground/50" suppressHydrationWarning>
                        {new Date(refundRequest.createdAt).toLocaleString("tr-TR")}
                      </td>
                      <td className="p-4">
                        <div className="font-semibold">{refundRequest.user.email || refundRequest.user.name || refundRequest.user.id}</div>
                        <div className="text-[11px] text-foreground/45">{refundRequest.id}</div>
                      </td>
                      <td className="p-4">
                        <span className={`rounded px-2 py-1 text-[11px] font-bold uppercase ${statusTone(refundRequest.status)}`}>
                          {refundRequest.status}
                        </span>
                        <div className="mt-2 text-[11px] text-foreground/45">{refundRequest.processingMode}</div>
                        {latestRefund ? (
                          <div className="mt-2 text-[11px] text-foreground/45">
                            Refund: {latestRefund.status}/{latestRefund.providerStatus || "n/a"}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-4 font-mono text-xs text-foreground/70">
                        {formatMoney(refundRequest.requestedAmount, refundRequest.paymentRecord.currency)}
                      </td>
                      <td className="p-4 max-w-sm text-xs text-foreground/60">
                        <div>{refundRequest.reason}</div>
                        {refundRequest.adminDecisionNote ? (
                          <div className="mt-2 text-[11px] text-foreground/40">Not: {refundRequest.adminDecisionNote}</div>
                        ) : null}
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex flex-col items-end gap-2">
                          {canManageRefunds && refundRequest.status === "PENDING" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => startApprove(refundRequest)}
                                className="inline-flex items-center gap-1.5 rounded bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-400 transition-colors hover:bg-emerald-500/20"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => startReject(refundRequest)}
                                className="inline-flex items-center gap-1.5 rounded bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 transition-colors hover:bg-red-500/20"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </button>
                            </>
                          ) : null}

                          {canCreateFromRequest ? (
                            <button
                              type="button"
                              onClick={() => startManualCreateFromRequest(refundRequest)}
                              className="inline-flex items-center gap-1.5 rounded bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-400 transition-colors hover:bg-blue-500/20"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Start Refund
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {refundRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-sm text-foreground/40">
                      Refund talebi bulunamadi.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-6">
          <div className="rounded-2xl border border-border/40 bg-white p-5 dark:border-border/10 dark:bg-white/5">
            <div className="flex items-center gap-2">
              <WalletCards className="h-4 w-4 text-blue-400" />
              <h2 className="text-sm font-black uppercase tracking-[0.18em] text-foreground/60">Manual Refund</h2>
            </div>

            <div className="mt-4 space-y-3">
              {actionablePayments.map((paymentRecord) => (
                <div key={paymentRecord.id} className="rounded-xl border border-border/10 bg-foreground/[0.02] p-4">
                  <div className="text-sm font-semibold">{paymentRecord.user.email || paymentRecord.user.name || paymentRecord.user.id}</div>
                  <div className="mt-1 text-xs text-foreground/50">{paymentRecord.kind}</div>
                  <div className="mt-2 text-xs text-foreground/60">
                    Kalan: {formatMoney(paymentRecord.remainingAmount, paymentRecord.currency)}
                  </div>
                  {canManageRefunds ? (
                    <button
                      type="button"
                      onClick={() => startManualCreateFromPayment(paymentRecord)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded bg-blue-500/10 px-3 py-1.5 text-xs font-bold text-blue-400 transition-colors hover:bg-blue-500/20"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Create Refund
                    </button>
                  ) : null}
                </div>
              ))}

              {actionablePayments.length === 0 ? (
                <p className="text-sm text-foreground/40">Manual refund icin uygun payment record bulunamadi.</p>
              ) : null}
            </div>
          </div>

          <div className="rounded-2xl border border-border/40 bg-white p-5 dark:border-border/10 dark:bg-white/5">
            <h2 className="text-sm font-black uppercase tracking-[0.18em] text-foreground/60">Refund Gecmisi</h2>
            <div className="mt-4 space-y-3">
              {refundRecords.map((refundRecord) => (
                <div key={refundRecord.id} className="rounded-xl border border-border/10 bg-foreground/[0.02] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold">
                        {refundRecord.paymentRecord.user.email || refundRecord.paymentRecord.user.name || refundRecord.paymentRecord.id}
                      </div>
                      <div className="mt-1 text-xs text-foreground/50">
                        {refundRecord.paymentRecord.kind} · {new Date(refundRecord.createdAt).toLocaleString("tr-TR")}
                      </div>
                    </div>
                    <span className={`rounded px-2 py-1 text-[11px] font-bold uppercase ${statusTone(refundRecord.status)}`}>
                      {refundRecord.status}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-foreground/65">
                    {formatMoney(refundRecord.amount, refundRecord.currency)} · provider: {refundRecord.providerStatus || "n/a"}
                  </div>
                  {refundRecord.reason ? <div className="mt-2 text-xs text-foreground/55">{refundRecord.reason}</div> : null}
                  {refundRecord.lastError ? (
                    <div className="mt-2 rounded bg-red-500/10 px-2 py-1 text-[11px] text-red-300">{refundRecord.lastError}</div>
                  ) : null}
                </div>
              ))}

              {refundRecords.length === 0 ? <p className="text-sm text-foreground/40">Refund kaydi bulunamadi.</p> : null}
            </div>
          </div>
        </section>
      </div>

      <AdminStepUpDialog
        open={pendingAction !== null}
        busy={stepUpBusy}
        error={stepUpError}
        title="Refund Islemi"
        description="Refund approve/reject/create kritik bir mutasyondur. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin."
        onCancel={() => {
          setPendingAction(null);
          setStepUpError(null);
        }}
        onSubmit={submitAction}
      />
    </div>
  );
}
