import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

jest.mock("server-only", () => ({}));

import { deleteDatabaseBackup, listDatabaseBackups } from "@/lib/admin/database-backups";

describe("database backup file helpers", () => {
  const previousBackupsEnabled = process.env.ADMIN_DATABASE_BACKUPS_ENABLED;
  const previousBackupDir = process.env.DATABASE_BACKUP_DIR;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "zakrom-backups-"));
    process.env.ADMIN_DATABASE_BACKUPS_ENABLED = "true";
    process.env.DATABASE_BACKUP_DIR = tempDir;
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  afterAll(() => {
    process.env.ADMIN_DATABASE_BACKUPS_ENABLED = previousBackupsEnabled;
    process.env.DATABASE_BACKUP_DIR = previousBackupDir;
  });

  it("lists backups newest first from metadata files", async () => {
    const older = {
      id: "older",
      fileName: "older.json",
      format: "logical-json" as const,
      createdAt: "2026-03-09T10:00:00.000Z",
      sizeBytes: 100,
      sha256: "old",
      createdBy: { userId: "1", email: "old@example.com" },
      tableCounts: { users: 1 },
    };
    const newer = {
      ...older,
      id: "newer",
      fileName: "newer.json",
      createdAt: "2026-03-10T10:00:00.000Z",
      sha256: "new",
    };

    await fs.writeFile(path.join(tempDir, "older.meta.json"), JSON.stringify(older), "utf8");
    await fs.writeFile(path.join(tempDir, "newer.meta.json"), JSON.stringify(newer), "utf8");

    const backups = await listDatabaseBackups();

    expect(backups.map((item) => item.fileName)).toEqual(["newer.json", "older.json"]);
  });

  it("deletes backup data and metadata files together", async () => {
    await fs.writeFile(path.join(tempDir, "sample.json"), "{\"ok\":true}", "utf8");
    await fs.writeFile(path.join(tempDir, "sample.meta.json"), "{\"id\":\"sample\"}", "utf8");

    await deleteDatabaseBackup("sample.json");

    await expect(fs.stat(path.join(tempDir, "sample.json"))).rejects.toThrow();
    await expect(fs.stat(path.join(tempDir, "sample.meta.json"))).rejects.toThrow();
  });
});
