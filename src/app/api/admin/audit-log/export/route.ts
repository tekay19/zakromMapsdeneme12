import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

const EXPORT_BATCH_SIZE = 250;
const EXPORT_MAX_ROWS = 5_000;

function csvEscape(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

const AUDIT_LOG_EXPORT_SELECT = {
  id: true,
  createdAt: true,
  actorUserId: true,
  actorRole: true,
  action: true,
  targetType: true,
  targetId: true,
  result: true,
  requestId: true,
  ip: true,
  route: true,
  actor: {
    select: {
      email: true,
      name: true,
    },
  },
  diff: true,
  metadata: true,
} as const;

type AuditLogExportRow = {
  id: string;
  createdAt: Date;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  result: string | null;
  requestId: string | null;
  ip: string | null;
  route: string | null;
  diff: unknown;
  metadata: unknown;
  actor: {
    email: string | null;
    name: string | null;
  } | null;
};

function buildCsvRow(log: AuditLogExportRow) {
  return [
    csvEscape(log.createdAt.toISOString()),
    csvEscape(log.actorUserId),
    csvEscape(log.actor?.email || log.actor?.name || ""),
    csvEscape(log.actorRole),
    csvEscape(log.action),
    csvEscape(log.targetType),
    csvEscape(log.targetId),
    csvEscape(log.result),
    csvEscape(log.requestId),
    csvEscape(log.ip),
    csvEscape(log.route),
    csvEscape(JSON.stringify(log.diff ?? null)),
    csvEscape(JSON.stringify(log.metadata ?? null)),
  ].join(",");
}

export async function GET(request: Request) {
  try {
    await requireAdmin("export_audit_log");

    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action")?.trim() || "";
    const search = searchParams.get("search")?.trim() || "";
    const targetType = searchParams.get("targetType")?.trim() || "";
    const result = searchParams.get("result")?.trim() || "";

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

    const encoder = new TextEncoder();
    const headerRow = [
      "createdAt",
      "actorUserId",
      "actorEmail",
      "actorRole",
      "action",
      "targetType",
      "targetId",
      "result",
      "requestId",
      "ip",
      "route",
      "diff",
      "metadata",
    ].join(",");

    let exportedCount = 0;
    let cursorId: string | null = null;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(`${headerRow}\n`));

        while (exportedCount < EXPORT_MAX_ROWS) {
          const remaining = EXPORT_MAX_ROWS - exportedCount;
          const logs = await prisma.auditLog.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: Math.min(EXPORT_BATCH_SIZE, remaining),
            ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
            select: AUDIT_LOG_EXPORT_SELECT,
          });

          if (logs.length === 0) {
            break;
          }

          controller.enqueue(encoder.encode(`${logs.map((log) => buildCsvRow(log)).join("\n")}\n`));
          exportedCount += logs.length;
          cursorId = logs[logs.length - 1]?.id ?? null;

          if (logs.length < Math.min(EXPORT_BATCH_SIZE, remaining)) {
            break;
          }
        }

        controller.close();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="audit-log-${Date.now()}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
