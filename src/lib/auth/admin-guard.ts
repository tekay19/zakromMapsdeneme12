import { auth } from "@/auth";
import {
    buildAdminAccessProfile,
    canAccessSuperAdminPanel,
    type AdminCapability,
} from "@/lib/admin/access";
import {
    StepUpFailedError,
    StepUpRequiredError,
    StepUpUnavailableError,
    stepUpErrorResponse,
} from "@/lib/admin/step-up";
import { jsonError } from "@/lib/api/responses";
import { prisma } from "@/lib/prisma";
import {
    getTwoFactorStateSyncPatch,
    hasEnabledTwoFactor,
} from "@/lib/auth/two-factor";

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

export async function requireAdmin(capability: AdminCapability = "access_super_admin_panel") {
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
            twoFactorEnabled: true,
            twoFactorEmailEnabled: true,
            twoFactorTotpEnabled: true,
            sessionNonce: true,
            jwtValidFrom: true,
        },
    });

    if (!user) {
        throw new UnauthorizedError("Kullanici bulunamadi.");
    }

    const twoFactorPatch = getTwoFactorStateSyncPatch(user);
    if (twoFactorPatch) {
        await prisma.user.update({
            where: { id: user.id },
            data: twoFactorPatch,
        });
        Object.assign(user, twoFactorPatch);
    }

    if (user.banned) {
        throw new BannedError();
    }

    const access = buildAdminAccessProfile(user.role);

    if (!canAccessSuperAdminPanel(user.role) || !access.capabilities[capability]) {
        throw new ForbiddenError();
    }

    if (!hasEnabledTwoFactor(user)) {
        throw new ForbiddenError("Super Admin islemleri icin 2FA zorunludur.");
    }

    return {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        sessionNonce: user.sessionNonce,
        jwtValidFrom: user.jwtValidFrom,
        access,
    };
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

    if (
        error instanceof StepUpRequiredError ||
        error instanceof StepUpFailedError ||
        error instanceof StepUpUnavailableError
    ) {
        return stepUpErrorResponse(error);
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
