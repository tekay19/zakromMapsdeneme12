import "server-only";

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { prisma } from "@/lib/prisma";

type BackupActor = {
  userId: string;
  email: string | null;
};

type TableCounts = Record<string, number>;

export type DatabaseBackupMetadata = {
  id: string;
  fileName: string;
  format: "logical-json";
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  createdBy: BackupActor;
  tableCounts: TableCounts;
};

type BackupPayload = {
  schemaVersion: 1;
  format: "logical-json";
  createdAt: string;
  createdBy: BackupActor;
  summary: {
    tableCounts: TableCounts;
  };
  data: Record<string, unknown>;
};

const BACKUP_FORMAT = "logical-json";
const BACKUP_FILE_REGEX = /^[a-zA-Z0-9._-]+\.json$/;

function getBackupDirectory() {
  const configured = (process.env.DATABASE_BACKUP_DIR || "").trim();
  return configured || path.join(process.cwd(), "backups", "database");
}

async function ensureBackupDirectory() {
  const dir = getBackupDirectory();
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

function createBackupId() {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const hh = String(now.getUTCHours()).padStart(2, "0");
  const mi = String(now.getUTCMinutes()).padStart(2, "0");
  const ss = String(now.getUTCSeconds()).padStart(2, "0");
  const ms = String(now.getUTCMilliseconds()).padStart(3, "0");
  return `zakrom-db-backup-${yyyy}${mm}${dd}-${hh}${mi}${ss}-${ms}`;
}

function resolveBackupPaths(fileName: string) {
  if (!BACKUP_FILE_REGEX.test(fileName) || fileName.endsWith(".meta.json")) {
    throw new Error("Gecersiz backup dosya adi.");
  }
  const directory = getBackupDirectory();
  const dataPath = path.join(directory, fileName);
  const metaPath = path.join(directory, fileName.replace(/\.json$/, ".meta.json"));
  return { directory, dataPath, metaPath };
}

async function writeBackupMetadata(metaPath: string, metadata: DatabaseBackupMetadata) {
  await fs.writeFile(metaPath, JSON.stringify(metadata, null, 2), "utf8");
}

async function readBackupMetadata(metaPath: string): Promise<DatabaseBackupMetadata | null> {
  try {
    const raw = await fs.readFile(metaPath, "utf8");
    return JSON.parse(raw) as DatabaseBackupMetadata;
  } catch {
    return null;
  }
}

export async function listDatabaseBackups(): Promise<DatabaseBackupMetadata[]> {
  const directory = await ensureBackupDirectory();
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const metadataFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".meta.json"))
    .map((entry) => path.join(directory, entry.name));

  const items = await Promise.all(metadataFiles.map((filePath) => readBackupMetadata(filePath)));

  return items
    .filter((item): item is DatabaseBackupMetadata => Boolean(item))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function createDatabaseBackup(actor: BackupActor): Promise<DatabaseBackupMetadata> {
  const createdAt = new Date().toISOString();

  const [
    users,
    accounts,
    sessions,
    apiKeys,
    searchHistory,
    searchReports,
    places,
    leads,
    verificationTokens,
    passwordResetTokens,
    emailVerificationTokens,
    emailChangeTokens,
    twoFactorTokens,
    auditLogs,
    searchCaches,
    deepQueryIndices,
    creditTransactions,
    stripeWebhookEvents,
  ] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.account.findMany({ orderBy: { id: "asc" } }),
    prisma.session.findMany({ orderBy: { id: "asc" } }),
    prisma.apiKey.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.searchHistory.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.searchReport.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.place.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.lead.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.verificationToken.findMany({ orderBy: { identifier: "asc" } }),
    prisma.passwordResetToken.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.emailVerificationToken.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.emailChangeToken.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.twoFactorToken.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.searchCache.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.deepQueryIndex.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.creditTransaction.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.stripeWebhookEvent.findMany({ orderBy: { receivedAt: "asc" } }),
  ]);

  const tableCounts: TableCounts = {
    users: users.length,
    accounts: accounts.length,
    sessions: sessions.length,
    apiKeys: apiKeys.length,
    searchHistory: searchHistory.length,
    searchReports: searchReports.length,
    places: places.length,
    leads: leads.length,
    verificationTokens: verificationTokens.length,
    passwordResetTokens: passwordResetTokens.length,
    emailVerificationTokens: emailVerificationTokens.length,
    emailChangeTokens: emailChangeTokens.length,
    twoFactorTokens: twoFactorTokens.length,
    auditLogs: auditLogs.length,
    searchCaches: searchCaches.length,
    deepQueryIndices: deepQueryIndices.length,
    creditTransactions: creditTransactions.length,
    stripeWebhookEvents: stripeWebhookEvents.length,
  };

  const payload: BackupPayload = {
    schemaVersion: 1,
    format: BACKUP_FORMAT,
    createdAt,
    createdBy: actor,
    summary: { tableCounts },
    data: {
      users,
      accounts,
      sessions,
      apiKeys,
      searchHistory,
      searchReports,
      places,
      leads,
      verificationTokens,
      passwordResetTokens,
      emailVerificationTokens,
      emailChangeTokens,
      twoFactorTokens,
      auditLogs,
      searchCaches,
      deepQueryIndices,
      creditTransactions,
      stripeWebhookEvents,
    },
  };

  const contents = JSON.stringify(payload, null, 2);
  const directory = await ensureBackupDirectory();
  const id = createBackupId();
  const fileName = `${id}.json`;
  const dataPath = path.join(directory, fileName);
  const metaPath = path.join(directory, `${id}.meta.json`);
  const sha256 = createHash("sha256").update(contents).digest("hex");
  const sizeBytes = Buffer.byteLength(contents, "utf8");

  await fs.writeFile(dataPath, contents, "utf8");

  const metadata: DatabaseBackupMetadata = {
    id,
    fileName,
    format: BACKUP_FORMAT,
    createdAt,
    sizeBytes,
    sha256,
    createdBy: actor,
    tableCounts,
  };

  await writeBackupMetadata(metaPath, metadata);

  return metadata;
}

export async function readDatabaseBackup(fileName: string) {
  const { dataPath, metaPath } = resolveBackupPaths(fileName);
  const [buffer, metadata] = await Promise.all([
    fs.readFile(dataPath),
    readBackupMetadata(metaPath),
  ]);

  if (!metadata) {
    throw new Error("Backup metadatasi bulunamadi.");
  }

  return { buffer, metadata };
}

export async function deleteDatabaseBackup(fileName: string) {
  const { dataPath, metaPath } = resolveBackupPaths(fileName);
  await Promise.allSettled([fs.unlink(dataPath), fs.unlink(metaPath)]);
}
