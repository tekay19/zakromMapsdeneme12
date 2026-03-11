import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { type Prisma } from "@prisma/client";

export async function GET(request: Request) {
    try {
        await requireAdmin();

        const { searchParams } = new URL(request.url);
        const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
        const search = searchParams.get("search")?.trim() || "";
        const type = searchParams.get("type") || "";
        const userId = searchParams.get("userId") || "";

        const where: Prisma.CreditTransactionWhereInput = {};

        if (search) {
            where.OR = [
                { user: { email: { contains: search, mode: "insensitive" } } },
                { description: { contains: search, mode: "insensitive" } },
            ];
        }

        if (type) {
            const allowedTypes = ["SEARCH", "DEEP_SEARCH", "PAGE_LOAD", "EXPORT", "PURCHASE", "BONUS", "ADMIN_ADJUSTMENT", "API_CACHE_HIT", "VISUAL_EXPORT"];
            if (allowedTypes.includes(type)) {
                where.type = type;
            }
        }

        if (userId) {
            where.userId = userId;
        }

        const [transactions, total] = await Promise.all([
            prisma.creditTransaction.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    user: {
                        select: {
                            id: true,
                            email: true,
                            name: true,
                        }
                    }
                }
            }),
            prisma.creditTransaction.count({ where }),
        ]);

        return Response.json({
            transactions,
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
