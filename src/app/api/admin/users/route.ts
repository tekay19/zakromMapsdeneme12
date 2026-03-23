import { APP_USER_ROLES, isManagedUserRole, isPrivilegedManagedRole } from "@/lib/admin/access";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { type Prisma } from "@prisma/client";
import { parseAdminCreateUserInput } from "@/lib/admin/user-management";
import { hashPassword } from "@/lib/auth/password";
import { logAuditEvent } from "@/lib/auth/audit";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { buildTwoFactorStateUpdate, normalizeTwoFactorState } from "@/lib/auth/two-factor";

export async function GET(request: Request) {
    try {
        const admin = await requireAdmin();

        const { searchParams } = new URL(request.url);
        const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
        const search = searchParams.get("search")?.trim() || "";
        const tier = searchParams.get("tier") || "";
        const role = searchParams.get("role") || "";
        const banned = searchParams.get("banned");
        const sortBy = searchParams.get("sortBy") || "createdAt";
        const sortOrderRaw = searchParams.get("sortOrder") || "desc";
        const sortOrder = ["asc", "desc"].includes(sortOrderRaw) ? sortOrderRaw as "asc" | "desc" : "desc";

        // Build where clause
        const where: Prisma.UserWhereInput = {};

        if (search) {
            where.OR = [
                { email: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
            ];
        }

        if (tier) {
            const allowedTiers = ["FREE", "STARTER", "PRO", "BUSINESS"];
            if (allowedTiers.includes(tier)) {
                where.subscriptionTier = tier;
            }
        }

        if (role) {
            if (isManagedUserRole(role)) {
                where.role = role;
            }
        }

        if (banned === "true") {
            where.banned = true;
        } else if (banned === "false") {
            where.banned = false;
        }

        // Allowed sort fields
        const allowedSorts = ["createdAt", "lastLoginAt", "credits", "email", "name"];
        const orderField = allowedSorts.includes(sortBy) ? sortBy : "createdAt";

        const [users, total] = await Promise.all([
            prisma.user.findMany({
                where,
                orderBy: { [orderField]: sortOrder },
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    id: true,
                    name: true,
                    email: true,
                    image: true,
                    role: true,
                    credits: true,
                    subscriptionTier: true,
                    banned: true,
                    bannedReason: true,
                    lastLoginAt: true,
                    createdAt: true,
                    twoFactorEnabled: true,
                    twoFactorTotpEnabled: true,
                    twoFactorEmailEnabled: true,
                    _count: {
                        select: {
                            apiKeys: { where: { revokedAt: null } },
                            searchHistory: true,
                            leads: true,
                        },
                    },
                },
            }),
            prisma.user.count({ where }),
        ]);

        return Response.json({
            users: users.map((user) => normalizeTwoFactorState(user)),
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

export async function POST(request: Request) {
    try {
        const admin = await requireAdmin("manage_users");

        const body = await readOptionalAdminJsonBody(request);

        const parsed = parseAdminCreateUserInput(body, admin.role);
        if (!parsed.ok) {
            return Response.json({ error: parsed.message }, { status: 400 });
        }

        if (isPrivilegedManagedRole(parsed.data.role)) {
            await requireAdminStepUp({
                adminUserId: admin.userId,
                action: "role_change",
                payload: extractAdminStepUpPayload(body),
                request,
            });
        }

        const existingUser = await prisma.user.findUnique({
            where: { email: parsed.data.email },
            select: { id: true },
        });

        if (existingUser) {
            return Response.json({ error: "Bu e-posta adresi zaten kayitli." }, { status: 409 });
        }

        const passwordHash = await hashPassword(parsed.data.password);
        const createdUser = await prisma.user.create({
            data: {
                name: parsed.data.name,
                email: parsed.data.email,
                passwordHash,
                emailVerified: new Date(),
                subscriptionTier: parsed.data.subscriptionTier,
                credits: parsed.data.credits,
                role: parsed.data.role,
                ...buildTwoFactorStateUpdate({
                    twoFactorEmailEnabled: true,
                    twoFactorTotpEnabled: false,
                }),
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                credits: true,
                subscriptionTier: true,
                createdAt: true,
            },
        });

        await logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_USER_CREATE",
            ip: request.headers.get("x-forwarded-for"),
            userAgent: request.headers.get("user-agent"),
            route: "/api/admin/users",
            metadata: {
                targetUserId: createdUser.id,
                targetEmail: createdUser.email,
                role: createdUser.role,
                subscriptionTier: createdUser.subscriptionTier,
                credits: createdUser.credits,
            },
        });

        return Response.json({
            success: true,
            user: {
                ...createdUser,
                createdAt: createdUser.createdAt.toISOString(),
            },
            availableRoles: APP_USER_ROLES,
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
