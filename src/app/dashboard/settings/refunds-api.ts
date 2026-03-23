import {
  readClientErrorMessage,
  type ClientErrorLikeResponse,
} from "@/lib/api/client-errors";

export type RefundPayment = {
  id: string;
  kind: string;
  status: string;
  currency: string;
  amountCaptured: number;
  amountRefunded: number;
  remainingAmount: number;
  createdAt: string;
  canRequestRefund: boolean;
};

export type RefundRequestRecord = {
  id: string;
  status: string;
  processingMode: string;
  requestedAmount: number;
  reason: string;
  adminDecisionNote: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  paymentRecord: RefundPayment;
  refundRecords: Array<{
    id: string;
    status: string;
    providerStatus: string | null;
    amount: number;
    currency: string;
    createdAt: string;
    lastError: string | null;
  }>;
};

async function readJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function getErrorMessage(payload: ClientErrorLikeResponse | null, fallback: string) {
  return readClientErrorMessage(payload, fallback);
}

export async function fetchRefundDashboard() {
  const response = await fetch("/api/dashboard/refunds", {
    method: "GET",
    cache: "no-store",
  });
  const payload = await readJson(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(payload, "Refund data could not be loaded."));
  }
  return payload.data as {
    payments: RefundPayment[];
    requests: RefundRequestRecord[];
  };
}

export async function createDashboardRefundRequest(args: {
  paymentRecordId: string;
  reason: string;
}) {
  const response = await fetch("/api/dashboard/refunds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const payload = await readJson(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(payload, "Refund request could not be created."));
  }
  return payload.data as RefundRequestRecord;
}

