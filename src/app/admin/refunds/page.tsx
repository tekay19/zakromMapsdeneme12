import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";

import { RefundsAdminClient } from "./RefundsAdminClient";

function serialize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_, currentValue) => (currentValue instanceof Date ? currentValue.toISOString() : currentValue)));
}

export const metadata = {
  title: "Refund Yonetimi | Super Admin Paneli",
};

export default async function AdminRefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  let admin;
  try {
    admin = await requireAdmin("manage_refunds");
  } catch {
    notFound();
  }

  const params = await searchParams;
  const status = String(params.status || "").trim();
  const search = String(params.search || "").trim();

  const requestWhere: any = {};
  if (status) {
    requestWhere.status = status;
  }
  if (search) {
    requestWhere.OR = [
      { id: { contains: search, mode: "insensitive" } },
      { reason: { contains: search, mode: "insensitive" } },
      { user: { email: { contains: search, mode: "insensitive" } } },
      { paymentRecord: { stripeCheckoutSessionId: { contains: search, mode: "insensitive" } } },
      { paymentRecord: { stripeInvoiceId: { contains: search, mode: "insensitive" } } },
    ];
  }

  const [refundRequests, refundRecords, paymentRecords] = await Promise.all([
    prisma.refundRequest.findMany({
      where: requestWhere,
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        user: {
          select: { id: true, email: true, name: true },
        },
        reviewedBy: {
          select: { id: true, email: true, name: true },
        },
        paymentRecord: true,
        refundRecords: {
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    prisma.refundRecord.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        paymentRecord: {
          include: {
            user: {
              select: { id: true, email: true, name: true },
            },
          },
        },
        refundRequest: true,
      },
    }),
    prisma.paymentRecord.findMany({
      where: {
        amountCaptured: { gt: 0 },
        amountRefunded: { lt: 2147483647 },
        status: {
          in: ["SUCCEEDED", "PARTIALLY_REFUNDED"],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        user: {
          select: { id: true, email: true, name: true },
        },
      },
    }),
  ]);

  const serializedRefundRequests = serialize(refundRequests) as any;
  const serializedRefundRecords = serialize(refundRecords) as any;
  const serializedPaymentRecords = serialize(
    paymentRecords.map((paymentRecord) => ({
      ...paymentRecord,
      remainingAmount: Math.max(0, paymentRecord.amountCaptured - paymentRecord.amountRefunded),
    }))
  ) as any;

  return (
    <RefundsAdminClient
      adminRole={admin.role}
      filters={{ status, search }}
      refundRequests={serializedRefundRequests}
      refundRecords={serializedRefundRecords}
      paymentRecords={serializedPaymentRecords}
    />
  );
}
