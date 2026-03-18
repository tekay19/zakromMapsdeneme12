import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { Prisma } from "@prisma/client";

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
  encryptedAtRest?: boolean;
  encryptionAlgorithm?: "aes-256-gcm" | null;
  encryptionKeyId?: string | null;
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

type EncryptedBackupEnvelope = {
  schemaVersion: 1;
  format: "logical-json";
  encrypted: true;
  algorithm: "aes-256-gcm";
  iv: string;
  authTag: string;
  ciphertext: string;
  keyId: string | null;
};

export type DatabaseBackupConfig = {
  enabled: boolean;
  directory: string;
  retentionCount: number | null;
};

const BACKUP_FORMAT = "logical-json";
const BACKUP_ENCRYPTION_ALGORITHM = "aes-256-gcm";
const BACKUP_FILE_REGEX = /^[a-zA-Z0-9._-]+\.json$/;
const BACKUP_DIRECTORY_MODE = 0o700;
const BACKUP_FILE_MODE = 0o600;
const DEFAULT_BACKUP_RETENTION_COUNT = 14;
const MAX_BACKUP_RETENTION_COUNT = 365;

export class DatabaseBackupsDisabledError extends Error {
  public readonly status = 503;
  public readonly code = "DATABASE_BACKUPS_DISABLED";

  constructor(message = "Veritabani yedekleme bu ortamda devre disi.") {
    super(message);
    this.name = "DatabaseBackupsDisabledError";
  }
}

export class InvalidDatabaseBackupFileError extends Error {
  public readonly status = 400;
  public readonly code = "INVALID_BACKUP_FILE";

  constructor(message = "Gecersiz backup dosya adi.") {
    super(message);
    this.name = "InvalidDatabaseBackupFileError";
  }
}

export class DatabaseBackupNotFoundError extends Error {
  public readonly status = 404;
  public readonly code = "DATABASE_BACKUP_NOT_FOUND";

  constructor(message = "Backup bulunamadi.") {
    super(message);
    this.name = "DatabaseBackupNotFoundError";
  }
}

export class DatabaseBackupIntegrityError extends Error {
  public readonly status = 500;
  public readonly code = "DATABASE_BACKUP_INTEGRITY_FAILED";

  constructor(message = "Backup butunluk dogrulamasi basarisiz.") {
    super(message);
    this.name = "DatabaseBackupIntegrityError";
  }
}

export class DatabaseBackupConfigurationError extends Error {
  public readonly status = 500;
  public readonly code = "DATABASE_BACKUP_CONFIGURATION_INVALID";

  constructor(message = "Backup sifreleme ayarlari gecersiz.") {
    super(message);
    this.name = "DatabaseBackupConfigurationError";
  }
}

function areDatabaseBackupsEnabled() {
  return (process.env.ADMIN_DATABASE_BACKUPS_ENABLED || "").trim().toLowerCase() === "true";
}

function assertDatabaseBackupsEnabled() {
  if (!areDatabaseBackupsEnabled()) {
    throw new DatabaseBackupsDisabledError();
  }
}

function getBackupDirectory() {
  const configured = (process.env.DATABASE_BACKUP_DIR || "").trim();
  return configured || path.join(process.cwd(), "backups", "database");
}

function getBackupEncryptionKeyId() {
  const configured = (process.env.DATABASE_BACKUP_ENCRYPTION_KEY_ID || "").trim();
  return configured || null;
}

function decodeBackupEncryptionKey(value: string) {
  const normalized = value.trim();

  if (/^[0-9a-fA-F]{64}$/.test(normalized)) {
    return Buffer.from(normalized, "hex");
  }

  try {
    const decoded = Buffer.from(normalized, "base64");
    const reEncoded = decoded.toString("base64").replace(/=+$/g, "");
    const normalizedInput = normalized.replace(/=+$/g, "");

    if (reEncoded === normalizedInput) {
      return decoded;
    }
  } catch {
    // Fall through to the validation error below.
  }

  throw new DatabaseBackupConfigurationError(
    "DATABASE_BACKUP_ENCRYPTION_KEY 32-byte base64 veya 64-karakter hex olmalidir."
  );
}

function getBackupEncryptionKey() {
  const raw = (process.env.DATABASE_BACKUP_ENCRYPTION_KEY || "").trim();
  if (!raw) {
    return null;
  }

  const decoded = decodeBackupEncryptionKey(raw);
  if (decoded.length !== 32) {
    throw new DatabaseBackupConfigurationError(
      "DATABASE_BACKUP_ENCRYPTION_KEY tam olarak 32 byte cozulmelidir."
    );
  }

  return decoded;
}

function getBackupRetentionCount() {
  const raw = (process.env.DATABASE_BACKUP_RETENTION_COUNT || "").trim();
  if (!raw) {
    return DEFAULT_BACKUP_RETENTION_COUNT;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_BACKUP_RETENTION_COUNT;
  }

  if (parsed === 0) {
    return null;
  }

  return Math.min(parsed, MAX_BACKUP_RETENTION_COUNT);
}

function formatBackupDirectoryLabel(directory: string) {
  const relative = path.relative(process.cwd(), directory);

  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative.replace(/\\/g, "/");
  }

  return directory;
}

function isFilesystemNotFoundError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export function getDatabaseBackupConfig(): DatabaseBackupConfig {
  const directory = path.resolve(getBackupDirectory());

  return {
    enabled: areDatabaseBackupsEnabled(),
    directory: formatBackupDirectoryLabel(directory),
    retentionCount: getBackupRetentionCount(),
  };
}

async function applyFilesystemMode(targetPath: string, mode: number) {
  if (process.platform === "win32") {
    return;
  }

  try {
    await fs.chmod(targetPath, mode);
  } catch {
    // Some filesystems do not support POSIX permissions; keep hardening best-effort.
  }
}

async function ensureBackupDirectory() {
  assertDatabaseBackupsEnabled();

  const directory = path.resolve(getBackupDirectory());
  await fs.mkdir(directory, { recursive: true, mode: BACKUP_DIRECTORY_MODE });
  await applyFilesystemMode(directory, BACKUP_DIRECTORY_MODE);
  return directory;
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
  const entropy = randomBytes(3).toString("hex");

  return `zakrom-db-backup-${yyyy}${mm}${dd}-${hh}${mi}${ss}-${ms}-${entropy}`;
}

function resolveBackupPaths(fileName: string) {
  if (!BACKUP_FILE_REGEX.test(fileName) || fileName.endsWith(".meta.json")) {
    throw new InvalidDatabaseBackupFileError();
  }

  const directory = path.resolve(getBackupDirectory());
  const dataPath = path.resolve(directory, fileName);
  const metaPath = path.resolve(directory, fileName.replace(/\.json$/, ".meta.json"));

  if (path.dirname(dataPath) !== directory || path.dirname(metaPath) !== directory) {
    throw new InvalidDatabaseBackupFileError();
  }

  return { directory, dataPath, metaPath };
}

async function atomicWriteFile(targetPath: string, contents: string | Buffer) {
  const tempPath = `${targetPath}.${process.pid}.${Date.now()}.${randomBytes(4).toString("hex")}.tmp`;

  try {
    await fs.writeFile(tempPath, contents, typeof contents === "string" ? { encoding: "utf8", mode: BACKUP_FILE_MODE } : { mode: BACKUP_FILE_MODE });
    await applyFilesystemMode(tempPath, BACKUP_FILE_MODE);
    await fs.rename(tempPath, targetPath);
    await applyFilesystemMode(targetPath, BACKUP_FILE_MODE);
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    throw error;
  }
}

async function writeBackupMetadata(metaPath: string, metadata: DatabaseBackupMetadata) {
  await atomicWriteFile(metaPath, JSON.stringify(metadata, null, 2));
}

function encryptBackupPayload(plaintext: Buffer): EncryptedBackupEnvelope | null {
  const encryptionKey = getBackupEncryptionKey();
  if (!encryptionKey) {
    return null;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv(BACKUP_ENCRYPTION_ALGORITHM, encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    schemaVersion: 1,
    format: BACKUP_FORMAT,
    encrypted: true,
    algorithm: BACKUP_ENCRYPTION_ALGORITHM,
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    keyId: getBackupEncryptionKeyId(),
  };
}

function isEncryptedBackupEnvelope(value: unknown): value is EncryptedBackupEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    "encrypted" in value &&
    (value as { encrypted?: unknown }).encrypted === true &&
    "algorithm" in value &&
    (value as { algorithm?: unknown }).algorithm === BACKUP_ENCRYPTION_ALGORITHM &&
    typeof (value as { iv?: unknown }).iv === "string" &&
    typeof (value as { authTag?: unknown }).authTag === "string" &&
    typeof (value as { ciphertext?: unknown }).ciphertext === "string"
  );
}

function decryptBackupEnvelope(envelope: EncryptedBackupEnvelope) {
  const encryptionKey = getBackupEncryptionKey();
  if (!encryptionKey) {
    throw new DatabaseBackupConfigurationError(
      "Encrypted backup okumak icin DATABASE_BACKUP_ENCRYPTION_KEY tanimlanmalidir."
    );
  }

  const iv = Buffer.from(envelope.iv, "base64");
  const authTag = Buffer.from(envelope.authTag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  const decipher = createDecipheriv(BACKUP_ENCRYPTION_ALGORITHM, encryptionKey, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

async function readBackupMetadata(metaPath: string): Promise<DatabaseBackupMetadata | null> {
  try {
    const raw = await fs.readFile(metaPath, "utf8");
    return JSON.parse(raw) as DatabaseBackupMetadata;
  } catch {
    return null;
  }
}

async function collectBackupSnapshot() {
  return prisma.$transaction(
    async (tx) => {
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
        twoFactorRecoveryCodes,
        userStepUpSessions,
        auditLogs,
        searchCaches,
        deepQueryIndices,
        creditTransactions,
        paymentRecords,
        refundRequests,
        refundRecords,
        stripeWebhookEvents,
        webhookReplayAttempts,
      ] = await Promise.all([
        tx.user.findMany({ orderBy: { createdAt: "asc" } }),
        tx.account.findMany({ orderBy: { id: "asc" } }),
        tx.session.findMany({ orderBy: { id: "asc" } }),
        tx.apiKey.findMany({ orderBy: { createdAt: "asc" } }),
        tx.searchHistory.findMany({ orderBy: { createdAt: "asc" } }),
        tx.searchReport.findMany({ orderBy: { createdAt: "asc" } }),
        tx.place.findMany({ orderBy: { createdAt: "asc" } }),
        tx.lead.findMany({ orderBy: { createdAt: "asc" } }),
        tx.verificationToken.findMany({ orderBy: { identifier: "asc" } }),
        tx.passwordResetToken.findMany({ orderBy: { createdAt: "asc" } }),
        tx.emailVerificationToken.findMany({ orderBy: { createdAt: "asc" } }),
        tx.emailChangeToken.findMany({ orderBy: { createdAt: "asc" } }),
        tx.twoFactorToken.findMany({ orderBy: { createdAt: "asc" } }),
        tx.twoFactorRecoveryCode.findMany({ orderBy: { createdAt: "asc" } }),
        tx.userStepUpSession.findMany({ orderBy: { createdAt: "asc" } }),
        tx.auditLog.findMany({ orderBy: { createdAt: "asc" } }),
        tx.searchCache.findMany({ orderBy: { createdAt: "asc" } }),
        tx.deepQueryIndex.findMany({ orderBy: { createdAt: "asc" } }),
        tx.creditTransaction.findMany({ orderBy: { createdAt: "asc" } }),
        tx.paymentRecord.findMany({ orderBy: { createdAt: "asc" } }),
        tx.refundRequest.findMany({ orderBy: { createdAt: "asc" } }),
        tx.refundRecord.findMany({ orderBy: { createdAt: "asc" } }),
        tx.stripeWebhookEvent.findMany({ orderBy: { receivedAt: "asc" } }),
        tx.webhookReplayAttempt.findMany({ orderBy: { startedAt: "asc" } }),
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
        twoFactorRecoveryCodes: twoFactorRecoveryCodes.length,
        userStepUpSessions: userStepUpSessions.length,
        auditLogs: auditLogs.length,
        searchCaches: searchCaches.length,
        deepQueryIndices: deepQueryIndices.length,
        creditTransactions: creditTransactions.length,
        paymentRecords: paymentRecords.length,
        refundRequests: refundRequests.length,
        refundRecords: refundRecords.length,
        stripeWebhookEvents: stripeWebhookEvents.length,
        webhookReplayAttempts: webhookReplayAttempts.length,
      };

      return {
        tableCounts,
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
          twoFactorRecoveryCodes,
          userStepUpSessions,
          auditLogs,
          searchCaches,
          deepQueryIndices,
          creditTransactions,
          paymentRecords,
          refundRequests,
          refundRecords,
          stripeWebhookEvents,
          webhookReplayAttempts,
        },
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    }
  );
}

async function pruneExpiredBackups() {
  const retentionCount = getBackupRetentionCount();
  if (retentionCount === null) {
    return;
  }

  const backups = await listDatabaseBackups();
  const staleBackups = backups.slice(retentionCount);

  if (staleBackups.length === 0) {
    return;
  }

  await Promise.allSettled(staleBackups.map((backup) => deleteDatabaseBackup(backup.fileName)));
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
  const snapshot = await collectBackupSnapshot();
  const payload: BackupPayload = {
    schemaVersion: 1,
    format: BACKUP_FORMAT,
    createdAt,
    createdBy: actor,
    summary: { tableCounts: snapshot.tableCounts },
    data: snapshot.data,
  };

  const plaintextContents = JSON.stringify(payload, null, 2);
  const plaintextBuffer = Buffer.from(plaintextContents, "utf8");
  const encryptedEnvelope = encryptBackupPayload(plaintextBuffer);
  const storedBuffer = encryptedEnvelope
    ? Buffer.from(JSON.stringify(encryptedEnvelope, null, 2), "utf8")
    : plaintextBuffer;
  const directory = await ensureBackupDirectory();
  const id = createBackupId();
  const fileName = `${id}.json`;
  const dataPath = path.join(directory, fileName);
  const metaPath = path.join(directory, `${id}.meta.json`);
  const sha256 = createHash("sha256").update(storedBuffer).digest("hex");
  const sizeBytes = storedBuffer.length;
  const metadata: DatabaseBackupMetadata = {
    id,
    fileName,
    format: BACKUP_FORMAT,
    createdAt,
    sizeBytes,
    sha256,
    encryptedAtRest: Boolean(encryptedEnvelope),
    encryptionAlgorithm: encryptedEnvelope?.algorithm ?? null,
    encryptionKeyId: encryptedEnvelope?.keyId ?? null,
    createdBy: actor,
    tableCounts: snapshot.tableCounts,
  };

  await atomicWriteFile(dataPath, storedBuffer);

  try {
    await writeBackupMetadata(metaPath, metadata);
  } catch (error) {
    await Promise.allSettled([fs.unlink(dataPath)]);
    throw error;
  }

  try {
    await pruneExpiredBackups();
  } catch (error) {
    console.warn("[DatabaseBackups] retention prune failed", error);
  }

  return metadata;
}

export async function readDatabaseBackupMetadata(fileName: string) {
  assertDatabaseBackupsEnabled();

  const { metaPath } = resolveBackupPaths(fileName);
  const metadata = await readBackupMetadata(metaPath);

  if (!metadata) {
    throw new DatabaseBackupNotFoundError();
  }

  return metadata;
}

export async function readDatabaseBackup(fileName: string) {
  assertDatabaseBackupsEnabled();

  const { dataPath, metaPath } = resolveBackupPaths(fileName);
  const [buffer, metadata] = await Promise.all([
    fs.readFile(dataPath).catch((error) => {
      if (isFilesystemNotFoundError(error)) {
        return null;
      }

      throw error;
    }),
    readBackupMetadata(metaPath),
  ]);

  if (!buffer || !metadata) {
    throw new DatabaseBackupNotFoundError("Backup metadatasi bulunamadi.");
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  if (sha256 !== metadata.sha256) {
    throw new DatabaseBackupIntegrityError();
  }

  if (!metadata.encryptedAtRest) {
    return { buffer, metadata };
  }

  let envelope: unknown;
  try {
    envelope = JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new DatabaseBackupIntegrityError("Encrypted backup formati bozuk.");
  }

  if (!isEncryptedBackupEnvelope(envelope)) {
    throw new DatabaseBackupIntegrityError("Encrypted backup zarfi gecersiz.");
  }

  return {
    buffer: decryptBackupEnvelope(envelope),
    metadata,
  };
}

export async function deleteDatabaseBackup(fileName: string) {
  assertDatabaseBackupsEnabled();

  const { dataPath, metaPath } = resolveBackupPaths(fileName);
  const metadata = await readBackupMetadata(metaPath);
  const results = await Promise.allSettled([fs.unlink(dataPath), fs.unlink(metaPath)]);
  const dataDeleted = results[0].status === "fulfilled";
  const metaDeleted = results[1].status === "fulfilled";

  if (!dataDeleted && !metaDeleted && !metadata) {
    throw new DatabaseBackupNotFoundError();
  }
}
