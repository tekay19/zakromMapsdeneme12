import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { type UserRole } from "@prisma/client";

// ── Role hierarchy (higher = more privileged) ──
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
    constructor(message = "Oturum açmanız gerekiyor.") {
        super(message);
        this.name = "UnauthorizedError";
    }
}

export class ForbiddenError extends Error {
    public status = 403;
    constructor(message = "Bu işlem için yetkiniz bulunmuyor.") {
        super(message);
        this.name = "ForbiddenError";
    }
}

export class BannedError extends Error {
    public status = 403;
    constructor(message = "Hesabınız askıya alınmıştır.") {
        super(message);
        this.name = "BannedError";
    }
}

/**
 * Verify the current session belongs to an admin user with the given minimum role.
 * Returns the admin user's id, email, and role on success.
 * Throws UnauthorizedError / ForbiddenError / BannedError otherwise.
 */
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
        throw new UnauthorizedError("Kullanıcı bulunamadı.");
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

/**
 * Check if a role meets or exceeds the minimum role.
 */
export function hasMinRole(userRole: UserRole, minRole: UserRole): boolean {
    return getRoleRank(userRole) >= getRoleRank(minRole);
}

/**
 * Get allowed super admin emails from environment.
 */
export function getSuperAdminEmails(): string[] {
    const raw = process.env.SUPER_ADMIN_EMAILS || "";
    return raw
        .split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
}

/**
 * Check if an email is allowed to be promoted to SUPER_ADMIN.
 */
export function canBecomeSuperAdmin(email: string | null | undefined): boolean {
    if (!email) return false;
    const allowed = getSuperAdminEmails();
    return allowed.includes(email.toLowerCase().trim());
}

/**
 * Helper to return a JSON error response from admin API routes.
 */
export function adminErrorResponse(error: unknown) {
    if (error instanceof UnauthorizedError) {
        return Response.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenError || error instanceof BannedError) {
        return Response.json({ error: error.message }, { status: 403 });
    }
    console.error("[Admin API Error]", error);
    return Response.json({ error: "Sunucu hatası oluştu." }, { status: 500 });
}
