import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

function csvEscape(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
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

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: {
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
      },
    });

    const rows = [
      [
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
      ].join(","),
      ...logs.map((log) =>
        [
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
        ].join(",")
      ),
    ];

    return new Response(rows.join("\n"), {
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
