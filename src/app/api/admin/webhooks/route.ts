import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { type Prisma } from "@prisma/client";

export async function GET(request: Request) {
    try {
        await requireAdmin();

        const { searchParams } = new URL(request.url);
        const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
        const type = searchParams.get("type") || "";
        const status = searchParams.get("status") || "";

        const where: Prisma.StripeWebhookEventWhereInput = {};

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

        return Response.json({
            webhooks,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
