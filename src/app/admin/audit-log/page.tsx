import { notFound } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";

import { AuditLogClient } from "./AuditLogClient";

export default async function AdminAuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    notFound();
  }

  const params = await searchParams;
  const page = Math.max(1, parseInt(String(params.page || "1"), 10));
  const limit = 30;
  const action = String(params.action || "").trim();
  const search = String(params.search || "").trim();
  const targetType = String(params.targetType || "").trim();
  const result = String(params.result || "").trim();

  const where: any = {};
  if (action) where.action = { contains: action, mode: "insensitive" };
  if (targetType) where.targetType = targetType;
  if (result) where.result = result;
  if (search) {
    where.OR = [
      { actor: { email: { contains: search, mode: "insensitive" } } },
      { actor: { name: { contains: search, mode: "insensitive" } } },
      { targetId: { contains: search, mode: "insensitive" } },
      { requestId: { contains: search, mode: "insensitive" } },
    ];
  }

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        actorUserId: true,
        actorRole: true,
        action: true,
        targetType: true,
        targetId: true,
        diff: true,
        result: true,
        ip: true,
        userAgent: true,
        route: true,
        requestId: true,
        metadata: true,
        createdAt: true,
        actor: {
          select: {
            email: true,
            name: true,
          },
        },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return (
    <AuditLogClient
      adminRole={admin.role}
      logs={JSON.parse(JSON.stringify(logs, (_, value) => (value instanceof Date ? value.toISOString() : value)))}
      pagination={{ page, limit, total, totalPages: Math.ceil(total / limit) }}
      filters={{ action, search, targetType, result }}
    />
  );
}
