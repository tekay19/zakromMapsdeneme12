import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-guard";
import { logAuditEvent } from "@/lib/auth/audit";
import { createDatabaseBackup, listDatabaseBackups } from "@/lib/admin/database-backups";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireAdmin("SUPER_ADMIN");
    const backups = await listDatabaseBackups();
    return Response.json({ backups });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin("SUPER_ADMIN");
    const backup = await createDatabaseBackup({
      userId: admin.userId,
      email: admin.email,
    });

    await logAuditEvent({
      userId: admin.userId,
      action: "ADMIN_DATABASE_BACKUP_CREATE",
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: "/api/admin/backups",
      metadata: {
        fileName: backup.fileName,
        sizeBytes: backup.sizeBytes,
        tableCounts: backup.tableCounts,
      },
    });

    return Response.json({ success: true, backup }, { status: 201 });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
