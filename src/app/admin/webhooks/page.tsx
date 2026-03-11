import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { WebhooksListClient } from "./WebhooksListClient";

export default async function AdminWebhooksPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        redirect("/dashboard");
    }

    const resolvedParams = await searchParams;
    const page = Math.max(1, parseInt((resolvedParams.page as string) || "1", 10));
    const limit = 20;
    const type = (resolvedParams.type as string) || "";
    const status = (resolvedParams.status as string) || "";

    let where: any = {};
    if (type) {
        where.type = type;
    }
    if (status === "failed") {
        where.lastError = { not: null };
        where.processedAt = null;
    } else if (status === "processed") {
        where.processedAt = { not: null };
    } else if (status === "pending") {
        where.processedAt = null;
        where.lastError = null;
    }

    const [webhooks, total] = await Promise.all([
        prisma.stripeWebhookEvent.findMany({
            where,
            orderBy: { receivedAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.stripeWebhookEvent.count({ where }),
    ]);

    const pagination = {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };

    const serialize = (obj: any) =>
        JSON.parse(JSON.stringify(obj, (_, v) => (v instanceof Date ? v.toISOString() : v)));

    return (
        <WebhooksListClient
            webhooks={serialize(webhooks)}
            pagination={pagination}
            filters={{ type, status }}
            adminRole={admin.role}
        />
    );
}
