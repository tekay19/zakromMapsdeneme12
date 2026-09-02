import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { logAuditEvent } from "@/lib/auth/audit";
import { isPrivilegedManagedRole } from "@/lib/admin/access";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { prisma } from "@/lib/prisma";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin("manage_user_status");
        const { id: targetUserId } = await params;

        const body = await readOptionalAdminJsonBody(request);
        const { reason } = body;

        await requireAdminStepUp({
            adminUserId: admin.userId,
            action: "user_ban",
            payload: extractAdminStepUpPayload(body),
            request,
        });

        if (!reason || typeof reason !== "string" || reason.trim().length < 3) {
            return Response.json({ error: "Ban sebebi belirtmelisiniz (min 3 karakter)." }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, email: true, role: true, banned: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanici bulunamadi." }, { status: 404 });
        }

        if (isPrivilegedManagedRole(targetUser.role)) {
            return Response.json({ error: "Super Admin kullanicilarini yasaklayamazsiniz." }, { status: 403 });
        }

        if (targetUser.id === admin.userId) {
            return Response.json({ error: "Kendinizi yasaklayamazsiniz." }, { status: 400 });
        }

        if (targetUser.banned) {
            return Response.json({ error: "Bu kullanici zaten yasaklanmis." }, { status: 400 });
        }

        await prisma.$transaction([
            prisma.user.update({
                where: { id: targetUserId },
                data: {
                    banned: true,
                    bannedAt: new Date(),
                    bannedReason: reason.trim(),
                    bannedBy: admin.userId,
                    // The legacy public API credential must die with the account, like ApiKey rows below.
                    apiKeyHash: null,
                },
            }),
            prisma.apiKey.updateMany({
                where: { userId: targetUserId, revokedAt: null },
                data: { revokedAt: new Date() },
            }),
        ]);
        await invalidateUserSessions(targetUserId, { rotateSessionNonce: true });

        void logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_BAN_USER",
            metadata: {
                targetUserId,
                targetEmail: targetUser.email,
                reason: reason.trim(),
            },
        });

        return Response.json({ success: true });
    } catch (error) {
        return adminErrorResponse(error);
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin("manage_user_status");
        const { id: targetUserId } = await params;
        const body = await readOptionalAdminJsonBody(request);

        await requireAdminStepUp({
            adminUserId: admin.userId,
            action: "user_ban",
            payload: extractAdminStepUpPayload(body),
            request,
        });

        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, email: true, banned: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanici bulunamadi." }, { status: 404 });
        }

        if (targetUser.id === admin.userId) {
            return Response.json({ error: "Kendinizi unban edemezsiniz." }, { status: 400 });
        }

        if (!targetUser.banned) {
            return Response.json({ error: "Bu kullanici zaten aktif." }, { status: 400 });
        }

        await prisma.user.update({
            where: { id: targetUserId },
            data: {
                banned: false,
                bannedAt: null,
                bannedReason: null,
                bannedBy: null,
            },
        });

        void logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_UNBAN_USER",
            metadata: {
                targetUserId,
                targetEmail: targetUser.email,
            },
        });

        return Response.json({ success: true });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
