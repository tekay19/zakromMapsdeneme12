import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-guard";
import { deleteDatabaseBackup, readDatabaseBackup } from "@/lib/admin/database-backups";
import { logAuditEvent } from "@/lib/auth/audit";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ fileName: string }> }
) {
  try {
    const admin = await requireAdmin("SUPER_ADMIN");
    const { fileName } = await params;
    const { buffer, metadata } = await readDatabaseBackup(fileName);

    await logAuditEvent({
      userId: admin.userId,
      action: "ADMIN_DATABASE_BACKUP_DOWNLOAD",
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: `/api/admin/backups/${fileName}`,
      metadata: {
        fileName,
      },
    });

    return new Response(buffer, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${metadata.fileName}"`,
      },
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ fileName: string }> }
) {
  try {
    const admin = await requireAdmin("SUPER_ADMIN");
    const { fileName } = await params;
    await deleteDatabaseBackup(fileName);

    await logAuditEvent({
      userId: admin.userId,
      action: "ADMIN_DATABASE_BACKUP_DELETE",
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: `/api/admin/backups/${fileName}`,
      metadata: {
        fileName,
      },
    });

    return Response.json({ success: true });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
