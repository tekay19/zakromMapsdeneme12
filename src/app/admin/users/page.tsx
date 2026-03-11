import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { redirect } from "next/navigation";
import { UsersListClient } from "./UsersListClient";

export default async function AdminUsersPage({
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

    const params = await searchParams;
    const page = Math.max(1, parseInt((params.page as string) || "1", 10));
    const limit = 20;
    const search = ((params.search as string) || "").trim();
    const tier = (params.tier as string) || "";
    const bannedFilter = (params.banned as string) || "";

    const where: any = {};

    if (search) {
        where.OR = [
            { email: { contains: search, mode: "insensitive" } },
            { name: { contains: search, mode: "insensitive" } },
        ];
    }
    if (tier) where.subscriptionTier = tier;
    if (bannedFilter === "true") where.banned = true;
    if (bannedFilter === "false") where.banned = false;

    const [users, total] = await Promise.all([
        prisma.user.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * limit,
            take: limit,
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                credits: true,
                subscriptionTier: true,
                banned: true,
                bannedReason: true,
                lastLoginAt: true,
                createdAt: true,
                twoFactorTotpEnabled: true,
                _count: {
                    select: {
                        apiKeys: { where: { revokedAt: null } },
                        searchHistory: true,
                    },
                },
            },
        }),
        prisma.user.count({ where }),
    ]);

    const serializedUsers = users.map((u) => ({
        ...u,
        lastLoginAt: u.lastLoginAt?.toISOString() || null,
        createdAt: u.createdAt.toISOString(),
    }));

    return (
        <UsersListClient
            users={serializedUsers}
            pagination={{
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            }}
            filters={{ search, tier, banned: bannedFilter }}
            adminRole={admin.role}
            currentAdminId={admin.userId}
        />
    );
}
