import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { resolveAdminCreditTransactionFilterValues } from "@/lib/billing/credit-transaction-types";
import { notFound } from "next/navigation";
import { CreditsListClient } from "./CreditsListClient";

export default async function AdminCreditsPage({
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

    const resolvedParams = await searchParams;
    const page = Math.max(1, parseInt((resolvedParams.page as string) || "1", 10));
    const limit = 20;
    const search = ((resolvedParams.search as string) || "").trim();
    const type = (resolvedParams.type as string) || "";

    let where: any = {};
    if (search) {
        where.OR = [
            { user: { email: { contains: search, mode: "insensitive" } } },
            { description: { contains: search, mode: "insensitive" } },
        ];
    }
    if (type) {
        const resolvedTypes = resolveAdminCreditTransactionFilterValues(type);
        if (resolvedTypes.length === 1) {
            where.type = resolvedTypes[0];
        } else if (resolvedTypes.length > 1) {
            where.type = { in: resolvedTypes };
        }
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

    const pagination = {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };

    const serialize = (obj: any) =>
        JSON.parse(JSON.stringify(obj, (_, v) => (v instanceof Date ? v.toISOString() : v)));

    return (
        <CreditsListClient
            transactions={serialize(transactions)}
            pagination={pagination}
            filters={{ search, type }}
            adminRole={admin.role}
        />
    );
}
