import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { notFound } from "next/navigation";
import { UserDetailClient } from "./UserDetailClient";
import { normalizeTwoFactorState } from "@/lib/auth/two-factor";

export default async function AdminUserDetail({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    let admin;
    try {
        admin = await requireAdmin();
    } catch {
        notFound();
    }

    const { id } = await params;

    const user = await prisma.user.findUnique({
        where: { id },
        select: {
            id: true,
            name: true,
            email: true,
            image: true,
            role: true,
            credits: true,
            subscriptionTier: true,
            banned: true,
            bannedAt: true,
            bannedReason: true,
            bannedBy: true,
            lastLoginAt: true,
            lastLoginIp: true,
            lastLoginUserAgent: true,
            twoFactorEnabled: true,
            twoFactorTotpEnabled: true,
            twoFactorEmailEnabled: true,
            stripeCustomerId: true,
            stripeSubscriptionId: true,
            stripeCurrentPeriodEnd: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    if (!user) {
        notFound();
    }

    // Get related data
    const [transactions, searchHistory, apiKeys, auditLogs] = await Promise.all([
        prisma.creditTransaction.findMany({
            where: { userId: id },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
                id: true,
                amount: true,
                type: true,
                description: true,
                metadata: true,
                createdAt: true,
            },
        }),
        prisma.searchHistory.findMany({
            where: { userId: id },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
                id: true,
                city: true,
                keyword: true,
                resultCount: true,
                createdAt: true,
            },
        }),
        prisma.apiKey.findMany({
            where: { userId: id },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                fingerprint: true,
                scopes: true,
                rateLimitPerMin: true,
                expiresAt: true,
                lastUsedAt: true,
                revokedAt: true,
                createdAt: true,
            },
        }),
        prisma.auditLog.findMany({
            where: {
                OR: [
                    { actorUserId: id },
                    { targetId: id },
                ],
            },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
                id: true,
                actorUserId: true,
                actorRole: true,
                action: true,
                ip: true,
                route: true,
                result: true,
                requestId: true,
                targetType: true,
                targetId: true,
                metadata: true,
                diff: true,
                createdAt: true,
            },
        }),
    ]);

    const serialize = (obj: any) =>
        JSON.parse(JSON.stringify(obj, (_, v) => (v instanceof Date ? v.toISOString() : v)));

    return (
        <UserDetailClient
            user={serialize(normalizeTwoFactorState(user))}
            transactions={serialize(transactions)}
            searchHistory={serialize(searchHistory)}
            apiKeys={serialize(apiKeys)}
            auditLogs={serialize(auditLogs)}
            adminRole={admin.role}
        />
    );
}
