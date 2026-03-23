"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";

import { DASHBOARD_PANEL_SYNC_EVENT } from "@/lib/panel-sync";
import {
  createDashboardRefundRequest,
  fetchRefundDashboard,
  type RefundPayment,
  type RefundRequestRecord,
} from "./refunds-api";

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: String(currency || "usd").toUpperCase(),
  }).format((amount || 0) / 100);
}

function statusMessage(status: string) {
  switch (status) {
    case "PENDING":
      return "Your request is under review.";
    case "APPROVED":
      return "Your request was approved and is waiting for the refund to start.";
    case "REJECTED":
      return "Your request was rejected.";
    case "PROCESSING":
      return "The Stripe refund is in progress.";
    case "COMPLETED":
      return "Refund completed.";
    case "FAILED":
      return "The refund failed.";
    default:
      return status;
  }
}

export function RefundsPanel() {
  const [payments, setPayments] = useState<RefundPayment[]>([]);
  const [requests, setRequests] = useState<RefundRequestRecord[]>([]);
  const [selectedPaymentId, setSelectedPaymentId] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchRefundDashboard();
      setPayments(data.payments || []);
      setRequests(data.requests || []);
      setSelectedPaymentId((current) => current || data.payments?.find((payment) => payment.canRequestRefund)?.id || "");
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Refund data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const handlePanelSync = () => {
      void refresh();
    };

    window.addEventListener(DASHBOARD_PANEL_SYNC_EVENT, handlePanelSync);
    return () => {
      window.removeEventListener(DASHBOARD_PANEL_SYNC_EVENT, handlePanelSync);
    };
  }, [refresh]);

  const selectablePayments = useMemo(
    () =>
      payments.filter((payment) => {
        const hasOpenRequest = requests.some(
          (request) =>
            request.paymentRecord.id === payment.id &&
            ["PENDING", "APPROVED", "PROCESSING", "COMPLETED"].includes(request.status)
        );
        return payment.canRequestRefund && !hasOpenRequest;
      }),
    [payments, requests]
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPaymentId || reason.trim().length < 10) {
      setError("Select a payment and enter a reason with at least 10 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      await createDashboardRefundRequest({
        paymentRecordId: selectedPaymentId,
        reason: reason.trim(),
      });
      setReason("");
      setNotice("Your refund request has been created.");
      await refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Refund request could not be created.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border/10 bg-card p-6 backdrop-blur-md">
      <div className="flex items-center gap-2">
        <RotateCcw className="h-5 w-5 text-primary" />
        <h3 className="text-lg font-bold text-foreground">Refund Request</h3>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Select an eligible payment and submit your reason. The Stripe refund is only started from the backend.
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-foreground/65">Eligible Payment</label>
          <select
            value={selectedPaymentId}
            onChange={(event) => setSelectedPaymentId(event.target.value)}
            disabled={loading || submitting || selectablePayments.length === 0}
            className="mt-2 h-11 w-full rounded-xl border border-border/10 bg-muted/20 px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {selectablePayments.length === 0 ? <option value="">No payment is eligible for a refund request.</option> : null}
            {selectablePayments.map((payment) => (
              <option key={payment.id} value={payment.id}>
                {payment.kind} · {formatMoney(payment.remainingAmount, payment.currency)} · {new Date(payment.createdAt).toLocaleDateString("en-US")}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-bold uppercase tracking-wider text-foreground/65">Reason for Request</label>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={4}
            placeholder="Explain why you are requesting a refund..."
            className="mt-2 w-full rounded-xl border border-border/10 bg-muted/20 px-3 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        {notice ? <p className="text-sm text-emerald-400">{notice}</p> : null}

        <button
          type="submit"
          disabled={loading || submitting || selectablePayments.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
          Create Refund Request
        </button>
      </form>

      <div className="mt-8 space-y-3">
        <h4 className="text-sm font-bold uppercase tracking-[0.18em] text-foreground/60">Request Status</h4>
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-foreground/50">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : requests.length === 0 ? (
          <p className="text-sm text-foreground/45">You do not have any refund requests yet.</p>
        ) : (
          requests.map((request) => (
            <div key={request.id} className="rounded-xl border border-border/10 bg-foreground/[0.02] p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    {request.paymentRecord.kind} · {formatMoney(request.requestedAmount, request.paymentRecord.currency)}
                  </div>
                  <div className="mt-1 text-xs text-foreground/50" suppressHydrationWarning>
                    {new Date(request.createdAt).toLocaleString("en-US")}
                  </div>
                </div>
                <span className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-primary">
                  {request.status}
                </span>
              </div>
              <p className="mt-3 text-sm text-foreground/70">{statusMessage(request.status)}</p>
              <p className="mt-2 text-xs text-foreground/55">{request.reason}</p>
              {request.adminDecisionNote ? (
                <p className="mt-2 text-xs text-foreground/50">Admin note: {request.adminDecisionNote}</p>
              ) : null}
              {request.refundRecords[0]?.lastError ? (
                <p className="mt-2 text-xs text-red-300">{request.refundRecords[0].lastError}</p>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}


