import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const requireAdminMock = jest.fn();
const adminErrorResponseMock = jest.fn((error: unknown) =>
  Response.json(
    { error: error instanceof Error ? error.message : "admin error" },
    { status: 500 }
  )
);

const extractAdminStepUpPayloadMock = jest.fn((body: any) => body?.stepUp ?? null);
const readOptionalAdminJsonBodyMock = jest.fn(async (request: Request) => {
  try {
    return await request.json();
  } catch {
    return {};
  }
});
const requireAdminStepUpMock = jest.fn(async () => undefined);

const listDatabaseBackupsMock = jest.fn();
const createDatabaseBackupMock = jest.fn();
const readDatabaseBackupMetadataMock = jest.fn();
const readDatabaseBackupMock = jest.fn();
const deleteDatabaseBackupMock = jest.fn();

const logAuditEventMock = jest.fn(async () => undefined);

jest.mock("@/lib/auth/admin-guard", () => ({
  requireAdmin: (...args: any[]) => requireAdminMock(...args),
  adminErrorResponse: (...args: any[]) => adminErrorResponseMock(...args),
}));

jest.mock("@/lib/admin/step-up", () => ({
  extractAdminStepUpPayload: (...args: any[]) => extractAdminStepUpPayloadMock(...args),
  readOptionalAdminJsonBody: (...args: any[]) => readOptionalAdminJsonBodyMock(...args),
  requireAdminStepUp: (...args: any[]) => requireAdminStepUpMock(...args),
}));

jest.mock("@/lib/admin/database-backups", () => ({
  listDatabaseBackups: (...args: any[]) => listDatabaseBackupsMock(...args),
  createDatabaseBackup: (...args: any[]) => createDatabaseBackupMock(...args),
  readDatabaseBackupMetadata: (...args: any[]) => readDatabaseBackupMetadataMock(...args),
  readDatabaseBackup: (...args: any[]) => readDatabaseBackupMock(...args),
  deleteDatabaseBackup: (...args: any[]) => deleteDatabaseBackupMock(...args),
  DatabaseBackupConfigurationError: class DatabaseBackupConfigurationError extends Error {
    status = 500;
    code = "DATABASE_BACKUP_CONFIGURATION_INVALID";
  },
  DatabaseBackupsDisabledError: class DatabaseBackupsDisabledError extends Error {
    status = 503;
    code = "DATABASE_BACKUPS_DISABLED";
  },
  InvalidDatabaseBackupFileError: class InvalidDatabaseBackupFileError extends Error {
    status = 400;
    code = "INVALID_BACKUP_FILE";
  },
  DatabaseBackupNotFoundError: class DatabaseBackupNotFoundError extends Error {
    status = 404;
    code = "DATABASE_BACKUP_NOT_FOUND";
  },
  DatabaseBackupIntegrityError: class DatabaseBackupIntegrityError extends Error {
    status = 500;
    code = "DATABASE_BACKUP_INTEGRITY_FAILED";
  },
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

import { GET as listBackupsGet, POST as createBackupPost } from "../route";
import { DELETE as deleteBackupDelete } from "../[fileName]/route";
import { POST as downloadBackupPost } from "../[fileName]/download/route";

const backupMetadata = {
  id: "backup-1",
  fileName: "zakrom-db-backup-20260318-120000-000-abc123.json",
  format: "logical-json" as const,
  createdAt: "2026-03-18T12:00:00.000Z",
  sizeBytes: 512,
  sha256: "sha256-value",
  createdBy: {
    userId: "admin-1",
    email: "admin@example.com",
  },
  tableCounts: {
    users: 10,
    leads: 25,
  },
};

describe("admin backup routes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      userId: "admin-1",
      role: "SUPER_ADMIN",
      email: "admin@example.com",
    });
  });

  it("lists available backups for authorized admins", async () => {
    listDatabaseBackupsMock.mockResolvedValue([backupMetadata]);

    const response = await listBackupsGet();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ backups: [backupMetadata] });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_database_backups");
    expect(listDatabaseBackupsMock).toHaveBeenCalled();
  });

  it("creates a backup through a step-up protected flow", async () => {
    createDatabaseBackupMock.mockResolvedValue(backupMetadata);

    const response = await createBackupPost(
      new Request("http://localhost/api/admin/backups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stepUp: { method: "totp", value: "123456" },
        }),
      })
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      backup: backupMetadata,
    });
    expect(requireAdminMock).toHaveBeenCalledWith("manage_database_backups");
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        adminUserId: "admin-1",
        action: "database_backup_manage",
        payload: { method: "totp", value: "123456" },
      })
    );
    expect(createDatabaseBackupMock).toHaveBeenCalledWith({
      userId: "admin-1",
      email: "admin@example.com",
    });
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_DATABASE_BACKUP_CREATE",
        targetId: "backup-1",
      })
    );
  });

  it("deletes a backup through a step-up protected flow", async () => {
    readDatabaseBackupMetadataMock.mockResolvedValue(backupMetadata);

    const response = await deleteBackupDelete(
      new Request(`http://localhost/api/admin/backups/${backupMetadata.fileName}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stepUp: { password: "StepUpPassword!234" },
        }),
      }),
      { params: Promise.resolve({ fileName: backupMetadata.fileName }) }
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      deletedBackup: {
        id: "backup-1",
        fileName: backupMetadata.fileName,
      },
    });
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "database_backup_manage",
        payload: { password: "StepUpPassword!234" },
      })
    );
    expect(deleteDatabaseBackupMock).toHaveBeenCalledWith(backupMetadata.fileName);
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_DATABASE_BACKUP_DELETE",
        targetId: "backup-1",
      })
    );
  });

  it("downloads a backup only after step-up verification", async () => {
    readDatabaseBackupMock.mockResolvedValue({
      buffer: Buffer.from('{"ok":true}', "utf8"),
      metadata: backupMetadata,
    });

    const response = await downloadBackupPost(
      new Request(`http://localhost/api/admin/backups/${backupMetadata.fileName}/download`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stepUp: { method: "totp", value: "654321" },
        }),
      }),
      { params: Promise.resolve({ fileName: backupMetadata.fileName }) }
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe('{"ok":true}');
    expect(response.headers.get("content-disposition")).toContain(backupMetadata.fileName);
    expect(requireAdminStepUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "database_backup_manage",
        payload: { method: "totp", value: "654321" },
      })
    );
    expect(readDatabaseBackupMock).toHaveBeenCalledWith(backupMetadata.fileName);
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_DATABASE_BACKUP_DOWNLOAD",
        targetId: "backup-1",
      })
    );
  });
});
