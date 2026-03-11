import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-guard";
import { logAuditEvent } from "@/lib/auth/audit";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin("SUPER_ADMIN");
    const { id: targetUserId } = await params;

    if (targetUserId === admin.userId) {
      return Response.json({ error: "Kendi hesabinizi silemezsiniz." }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        role: true,
      },
    });

    if (!targetUser) {
      return Response.json({ error: "Kullanici bulunamadi." }, { status: 404 });
    }

    if (targetUser.role === "SUPER_ADMIN") {
      return Response.json({ error: "SUPER_ADMIN hesaplari panelden silinemez." }, { status: 403 });
    }

    await prisma.$transaction([
      prisma.auditLog.updateMany({
        where: { userId: targetUserId },
        data: { userId: null },
      }),
      prisma.creditTransaction.deleteMany({
        where: { userId: targetUserId },
      }),
      prisma.user.delete({
        where: { id: targetUserId },
      }),
    ]);

    await logAuditEvent({
      userId: admin.userId,
      action: "ADMIN_USER_DELETE",
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: `/api/admin/users/${targetUserId}`,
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
