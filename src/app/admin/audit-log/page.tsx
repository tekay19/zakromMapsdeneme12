import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { AuditLogClient } from "./AuditLogClient";

export default async function AdminAuditLogPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    try {
        await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    const params = await searchParams;
    const page = Math.max(1, parseInt((params.page as string) || "1", 10));
    const limit = 30;
    const action = ((params.action as string) || "").trim();
    const search = ((params.search as string) || "").trim();

    const where: any = {};
    if (action) where.action = { contains: action, mode: "insensitive" };
    if (search) {
        where.user = { email: { contains: search, mode: "insensitive" } };
    }

    const [logs, total] = await Promise.all([
        prisma.auditLog.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
            select: {
                id: true,
                action: true,
                ip: true,
                userAgent: true,
                route: true,
                metadata: true,
                createdAt: true,
                user: { select: { email: true, name: true } },
            },
        }),
        prisma.auditLog.count({ where }),
    ]);

    return (
        <AuditLogClient
            logs={logs.map((l) => ({
                ...l,
                createdAt: l.createdAt.toISOString(),
                metadata: l.metadata as any,
            }))}
            pagination={{ page, limit, total, totalPages: Math.ceil(total / limit) }}
            filters={{ action, search }}
        />
    );
}
