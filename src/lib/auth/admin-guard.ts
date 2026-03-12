import { type UserRole } from "@prisma/client";

import { auth } from "@/auth";
import { jsonError } from "@/lib/api/responses";
import { prisma } from "@/lib/prisma";

const ROLE_HIERARCHY = new Map<string, number>([
    ["USER", 0],
    ["SUPPORT", 1],
    ["ADMIN", 2],
    ["SUPER_ADMIN", 3],
]);

function getRoleRank(role: string): number {
    return ROLE_HIERARCHY.get(role) ?? -1;
}

export class UnauthorizedError extends Error {
    public status = 401;

    constructor(message = "Oturum acmaniz gerekiyor.") {
        super(message);
        this.name = "UnauthorizedError";
    }
}

export class ForbiddenError extends Error {
    public status = 403;

    constructor(message = "Bu islem icin yetkiniz bulunmuyor.") {
        super(message);
        this.name = "ForbiddenError";
    }
}

export class BannedError extends Error {
    public status = 403;

    constructor(message = "Hesabiniz askiya alinmistir.") {
        super(message);
        this.name = "BannedError";
    }
}

export async function requireAdmin(minRole: UserRole = "SUPER_ADMIN") {
    const session = await auth();

    if (!session?.user?.id) {
        throw new UnauthorizedError();
    }

    const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
            id: true,
            email: true,
            name: true,
            role: true,
            banned: true,
        },
    });

    if (!user) {
        throw new UnauthorizedError("Kullanici bulunamadi.");
    }

    if (user.banned) {
        throw new BannedError();
    }

    if (getRoleRank(user.role) < getRoleRank(minRole)) {
        throw new ForbiddenError();
    }

    return {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
    };
}

export function hasMinRole(userRole: UserRole, minRole: UserRole): boolean {
    return getRoleRank(userRole) >= getRoleRank(minRole);
}

export function getSuperAdminEmails(): string[] {
    const raw = process.env.SUPER_ADMIN_EMAILS || "";
    return raw
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
}

export function canBecomeSuperAdmin(email: string | null | undefined): boolean {
    if (!email) return false;
    const allowed = getSuperAdminEmails();
    return allowed.includes(email.toLowerCase().trim());
}

export function adminErrorResponse(error: unknown) {
    if (error instanceof UnauthorizedError) {
        return jsonError({ status: 401, code: "UNAUTHORIZED", message: error.message });
    }

    if (error instanceof ForbiddenError || error instanceof BannedError) {
        return jsonError({ status: 403, code: "FORBIDDEN", message: error.message });
    }

    console.error("[Admin API Error]", error);
    return jsonError({
        status: 500,
        code: "INTERNAL_SERVER_ERROR",
        message: "Sunucu hatasi olustu.",
    });
}
