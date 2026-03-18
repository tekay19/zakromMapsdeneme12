import { logAuditEvent } from "@/lib/auth/audit";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import {
  createDatabaseBackup,
  DatabaseBackupConfigurationError,
  DatabaseBackupIntegrityError,
  DatabaseBackupNotFoundError,
  DatabaseBackupsDisabledError,
  InvalidDatabaseBackupFileError,
  listDatabaseBackups,
} from "@/lib/admin/database-backups";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { jsonError } from "@/lib/api/responses";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "cache-control": "no-store",
};

function withNoStore(response: Response) {
  response.headers.set("cache-control", "no-store");
  return response;
}

function backupErrorResponse(error: unknown) {
  if (
    error instanceof DatabaseBackupsDisabledError ||
    error instanceof DatabaseBackupConfigurationError ||
    error instanceof InvalidDatabaseBackupFileError ||
    error instanceof DatabaseBackupNotFoundError ||
    error instanceof DatabaseBackupIntegrityError
  ) {
    return jsonError({
      status: error.status,
      code: error.code,
      message: error.message,
      headers: NO_STORE_HEADERS,
    });
  }

  return withNoStore(adminErrorResponse(error));
}

export async function GET() {
  try {
    await requireAdmin("manage_database_backups");
    const backups = await listDatabaseBackups();

    return Response.json(
      {
        backups,
      },
      {
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    return backupErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin("manage_database_backups");
    const body = await readOptionalAdminJsonBody(request);

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "database_backup_manage",
      payload: extractAdminStepUpPayload(body),
      request,
    });

    const backup = await createDatabaseBackup({
      userId: admin.userId,
      email: admin.email,
    });

    void logAuditEvent({
      actorUserId: admin.userId,
      actorRole: admin.role,
      action: "ADMIN_DATABASE_BACKUP_CREATE",
      targetType: "database_backup",
      targetId: backup.id,
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: new URL(request.url).pathname,
      metadata: {
        fileName: backup.fileName,
        format: backup.format,
        sizeBytes: backup.sizeBytes,
        sha256: backup.sha256,
        encryptedAtRest: backup.encryptedAtRest ?? false,
        encryptionAlgorithm: backup.encryptionAlgorithm ?? null,
        encryptionKeyId: backup.encryptionKeyId ?? null,
        tableCounts: backup.tableCounts,
      },
    });

    return Response.json(
      {
        success: true,
        backup,
      },
      {
        status: 201,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    return backupErrorResponse(error);
  }
}
