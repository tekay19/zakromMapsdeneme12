import { requireAdmin, adminErrorResponse, canBecomeSuperAdmin } from "@/lib/auth/admin-guard";
import { APP_USER_ROLES, isManagedUserRole, isPrivilegedManagedRole } from "@/lib/admin/access";
import { logAuditEvent } from "@/lib/auth/audit";
import { prisma } from "@/lib/prisma";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";
import { buildTwoFactorStateUpdate } from "@/lib/auth/two-factor";

export async function PUT(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin("manage_user_roles");
        const { id: targetUserId } = await params;

        const body = await readOptionalAdminJsonBody(request);
        const { role: newRole } = body;

        await requireAdminStepUp({
            adminUserId: admin.userId,
            action: "role_change",
            payload: extractAdminStepUpPayload(body),
            request,
        });

        if (!isManagedUserRole(newRole)) {
            return Response.json({ error: "Gecersiz rol." }, { status: 400 });
        }

        if (targetUserId === admin.userId) {
            return Response.json({ error: "Kendi rolunuzu degistiremezsiniz." }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, email: true, role: true, twoFactorTotpEnabled: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanici bulunamadi." }, { status: 404 });
        }

        if (isPrivilegedManagedRole(newRole) && !canBecomeSuperAdmin(targetUser.email)) {
            return Response.json(
                { error: "Bu e-posta SUPER_ADMIN yetkisi alamaz. SUPER_ADMIN_EMAILS env listesine ekleyin." },
                { status: 403 }
            );
        }

        if (targetUser.role === newRole) {
            return Response.json({ error: "Kullanici zaten bu rolde." }, { status: 400 });
        }

        await prisma.user.update({
            where: { id: targetUserId },
            data: isPrivilegedManagedRole(newRole)
                ? {
                    role: newRole,
                    ...buildTwoFactorStateUpdate({
                        twoFactorEmailEnabled: true,
                        twoFactorTotpEnabled: targetUser.twoFactorTotpEnabled,
                    }),
                }
                : { role: newRole },
        });
        await invalidateUserSessions(targetUserId, { rotateSessionNonce: true });

        void logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_ROLE_CHANGE",
            metadata: {
                targetUserId,
                targetEmail: targetUser.email,
                previousRole: targetUser.role,
                newRole,
            },
        });

        return Response.json({
            success: true,
            previousRole: targetUser.role,
            newRole,
            availableRoles: APP_USER_ROLES,
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
