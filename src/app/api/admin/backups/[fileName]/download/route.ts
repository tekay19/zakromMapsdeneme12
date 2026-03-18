import { logAuditEvent } from "@/lib/auth/audit";
import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import {
  DatabaseBackupConfigurationError,
  DatabaseBackupIntegrityError,
  DatabaseBackupNotFoundError,
  DatabaseBackupsDisabledError,
  InvalidDatabaseBackupFileError,
  readDatabaseBackup,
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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ fileName: string }> }
) {
  try {
    const admin = await requireAdmin("manage_database_backups");
    const { fileName } = await params;
    const body = await readOptionalAdminJsonBody(request);

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "database_backup_manage",
      payload: extractAdminStepUpPayload(body),
      request,
    });

    const { buffer, metadata } = await readDatabaseBackup(fileName);

    void logAuditEvent({
      actorUserId: admin.userId,
      actorRole: admin.role,
      action: "ADMIN_DATABASE_BACKUP_DOWNLOAD",
      targetType: "database_backup",
      targetId: metadata.id,
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: new URL(request.url).pathname,
      metadata: {
        fileName: metadata.fileName,
        sizeBytes: metadata.sizeBytes,
        sha256: metadata.sha256,
        encryptedAtRest: metadata.encryptedAtRest ?? false,
        encryptionAlgorithm: metadata.encryptionAlgorithm ?? null,
        encryptionKeyId: metadata.encryptionKeyId ?? null,
      },
    });

    return new Response(buffer, {
      status: 200,
      headers: {
        "cache-control": "no-store",
        "content-disposition": `attachment; filename="${metadata.fileName}"; filename*=UTF-8''${encodeURIComponent(
          metadata.fileName
        )}`,
        "content-length": String(buffer.length),
        "content-type": "application/json; charset=utf-8",
      },
    });
  } catch (error) {
    return backupErrorResponse(error);
  }
}
