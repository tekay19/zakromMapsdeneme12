import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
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
        redirect("/dashboard");
    }

    const resolvedParams = await searchParams;
    const page = Math.max(1, parseInt((resolvedParams.page as string) || "1", 10));
    const limit = 20;
    const search = ((resolvedParams.search as string) || "").trim();
    const type = (resolvedParams.type as string) || "";

    // Build fetch URL
    const url = new URL("/api/admin/credits", process.env.NEXTAUTH_URL || "http://localhost:3000");
    url.searchParams.set("page", page.toString());
    url.searchParams.set("limit", limit.toString());
    if (search) url.searchParams.set("search", search);
    if (type) url.searchParams.set("type", type);

    // Instead of full fetch we can just borrow the logic or fetch directly
    // Doing it cleanly via internal server fetch if token allows, but safer to just query DB here
    // since we're in a Server Component anyway:

    let where: any = {};
    if (search) {
        where.OR = [
            { user: { email: { contains: search, mode: "insensitive" } } },
            { description: { contains: search, mode: "insensitive" } },
        ];
    }
    if (type) {
        where.type = type;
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
