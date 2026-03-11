import { requireAdmin, adminErrorResponse, canBecomeSuperAdmin } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";
import { UserRole } from "@prisma/client";

export async function PUT(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        // Only SUPER_ADMIN can change roles
        const admin = await requireAdmin("SUPER_ADMIN");
        const { id: targetUserId } = await params;

        const body = await request.json();
        const { role: newRole } = body;

        // Validate role
        const validRoles: UserRole[] = ["USER", "SUPER_ADMIN"];
        if (!validRoles.includes(newRole)) {
            return Response.json({ error: "Geçersiz rol." }, { status: 400 });
        }

        // Can't change own role
        if (targetUserId === admin.userId) {
            return Response.json({ error: "Kendi rolünüzü değiştiremezsiniz." }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, email: true, role: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
        }

        // SUPER_ADMIN can only be assigned to whitelisted emails
        if (newRole === "SUPER_ADMIN" && !canBecomeSuperAdmin(targetUser.email)) {
            return Response.json(
                { error: "Bu e-posta SUPER_ADMIN yetkisi alamaz. SUPER_ADMIN_EMAILS env listesine ekleyin." },
                { status: 403 }
            );
        }

        if (targetUser.role === newRole) {
            return Response.json({ error: "Kullanıcı zaten bu rolde." }, { status: 400 });
        }

        await prisma.user.update({
            where: { id: targetUserId },
            data: { role: newRole },
        });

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
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
