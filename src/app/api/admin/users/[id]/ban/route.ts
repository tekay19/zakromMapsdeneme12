import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";

// POST /api/admin/users/[id]/ban — Ban a user
export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin();
        const { id: targetUserId } = await params;

        const body = await request.json();
        const { reason } = body;

        if (!reason || typeof reason !== "string" || reason.trim().length < 3) {
            return Response.json({ error: "Ban sebebi belirtmelisiniz (min 3 karakter)." }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, email: true, role: true, banned: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
        }

        // Can't ban other SUPER_ADMINs
        if (targetUser.role === "SUPER_ADMIN") {
            return Response.json(
                { error: "SUPER_ADMIN kullanıcıları yasaklayamazsınız." },
                { status: 403 }
            );
        }

        // Can't ban yourself
        if (targetUser.id === admin.userId) {
            return Response.json({ error: "Kendinizi yasaklayamazsınız." }, { status: 400 });
        }

        if (targetUser.banned) {
            return Response.json({ error: "Bu kullanıcı zaten yasaklanmış." }, { status: 400 });
        }

        // Ban user + revoke all active API keys + invalidate sessions
        await prisma.$transaction([
            prisma.user.update({
                where: { id: targetUserId },
                data: {
                    banned: true,
                    bannedAt: new Date(),
                    bannedReason: reason.trim(),
                    bannedBy: admin.userId,
                    jwtValidFrom: new Date(), // Immediately invalidate all active sessions
                },
            }),
            prisma.apiKey.updateMany({
                where: { userId: targetUserId, revokedAt: null },
                data: { revokedAt: new Date() },
            }),
        ]);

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

// DELETE /api/admin/users/[id]/ban — Unban a user
export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin();
        const { id: targetUserId } = await params;

        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, email: true, banned: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
        }

        if (!targetUser.banned) {
            return Response.json({ error: "Bu kullanıcı zaten aktif." }, { status: 400 });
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
