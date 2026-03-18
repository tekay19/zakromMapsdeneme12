import { jsonError } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyPassword } from "@/lib/auth/password";
import { verifyTotp } from "@/lib/auth/totp";
import {
  ADMIN_STEP_UP_METHODS,
  type AdminCriticalMutationAction,
  type AdminStepUpMethod,
  type AdminStepUpPayload,
} from "@/lib/admin/mutation-security";
import { rateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/prisma";

const STEP_UP_ACTION_LABELS: Record<AdminCriticalMutationAction, string> = {
  user_ban: "kullanici yasaklama",
  user_credits: "kredi degistirme",
  impersonation_start: "impersonation baslatma",
  webhook_replay: "webhook replay",
  role_change: "rol/yetki degisikligi",
  tier_change: "paket degistirme",
  refund_mutation: "refund islemi",
  database_backup_manage: "veritabani yedegi yonetimi",
  cache_evict: "cache temizleme",
  feature_flag_update: "feature flag degisikligi",
};

export class StepUpRequiredError extends Error {
  public readonly status = 428;
  public readonly code = "STEP_UP_REQUIRED";

  constructor(public readonly methods: readonly AdminStepUpMethod[]) {
    super("Bu kritik islem icin ek dogrulama zorunludur.");
    this.name = "StepUpRequiredError";
  }
}

export class StepUpFailedError extends Error {
  public readonly status = 401;
  public readonly code = "STEP_UP_FAILED";

  constructor(message = "Step-up dogrulamasi basarisiz.") {
    super(message);
    this.name = "StepUpFailedError";
  }
}

export class StepUpUnavailableError extends Error {
  public readonly status = 403;
  public readonly code = "STEP_UP_UNAVAILABLE";

  constructor(message = "Bu kritik islem icin kullanilabilir step-up yontemi bulunamadi.") {
    super(message);
    this.name = "StepUpUnavailableError";
  }
}

export class AdminInvalidJsonBodyError extends Error {
  public readonly status = 400;
  public readonly code = "INVALID_BODY";

  constructor(message = "Gecersiz istek govdesi.") {
    super(message);
    this.name = "AdminInvalidJsonBodyError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeStepUpMethod(value: unknown): AdminStepUpMethod | null {
  if (typeof value !== "string") return null;
  return ADMIN_STEP_UP_METHODS.includes(value as AdminStepUpMethod) ? (value as AdminStepUpMethod) : null;
}

function resolveStepUpValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function resolveAvailableMethods(user: {
  passwordHash: string | null;
  twoFactorTotpEnabled: boolean;
  totpSecretEnc: string | null;
}) {
  const methods: AdminStepUpMethod[] = [];

  if (user.passwordHash) {
    methods.push("password");
  }

  if (user.twoFactorTotpEnabled && user.totpSecretEnc) {
    methods.push("totp");
  }

  return methods;
}

export async function readOptionalAdminJsonBody(request: Request) {
  const raw = await request.text();
  if (!raw.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new AdminInvalidJsonBodyError();
  }
}

export function extractAdminStepUpPayload(rawBody: unknown): AdminStepUpPayload | null {
  if (!isRecord(rawBody)) {
    return null;
  }

  // Preferred: nested format { stepUp: { method, value } } (used by AdminStepUpDialog)
  if (isRecord(rawBody.stepUp)) {
    const method = normalizeStepUpMethod(rawBody.stepUp.method);
    const value = resolveStepUpValue(rawBody.stepUp.value);
    if (method && value) return { method, value };
  }

  // Fallback: direct format { method: "password", password: "..." }
  const method = normalizeStepUpMethod(rawBody.method);
  if (method === "password") {
    const value = resolveStepUpValue(rawBody.password);
    if (value) return { method, value };
  }
  if (method === "totp") {
    const value = resolveStepUpValue(rawBody.totpCode ?? rawBody.otp ?? rawBody.code);
    if (value) return { method, value };
  }

  return null;
}

export async function requireAdminStepUp(options: {
  adminUserId: string;
  action: AdminCriticalMutationAction;
  payload: AdminStepUpPayload | null;
  request: Request;
}) {
  const { adminUserId, action, payload, request } = options;

  const adminUser = await prisma.user.findUnique({
    where: { id: adminUserId },
    select: {
      email: true,
      passwordHash: true,
      twoFactorTotpEnabled: true,
      totpSecretEnc: true,
    },
  });

  if (!adminUser) {
    throw new StepUpFailedError("Admin kullanicisi bulunamadi.");
  }

  const availableMethods = resolveAvailableMethods(adminUser);
  if (availableMethods.length === 0) {
    throw new StepUpUnavailableError();
  }

  if (!payload || !availableMethods.includes(payload.method) || payload.value.length === 0) {
    throw new StepUpRequiredError(availableMethods);
  }

  const stepUpRateLimit = await rateLimit(`admin-step-up:${adminUserId}`, { limit: 5, windowMs: 300_000 });
  if (!stepUpRateLimit.allowed) {
    throw new StepUpFailedError("Cok fazla step-up denemesi. Lutfen biraz sonra tekrar deneyin.");
  }

  let verified = false;

  if (payload.method === "password" && adminUser.passwordHash) {
    verified = await verifyPassword(payload.value, adminUser.passwordHash);
  } else if (payload.method === "totp" && adminUser.twoFactorTotpEnabled && adminUser.totpSecretEnc) {
    try {
      const secret = decryptSecret(adminUser.totpSecretEnc);
      verified = verifyTotp(payload.value, secret);
    } catch {
      verified = false;
    }
  }

  if (!verified) {
    await logAuditEvent({
      userId: adminUserId,
      action: "ADMIN_STEP_UP_FAILED",
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: new URL(request.url).pathname,
      metadata: {
        stepUpAction: action,
        stepUpActionLabel: STEP_UP_ACTION_LABELS[action],
        method: payload.method,
      },
    });

    throw new StepUpFailedError();
  }

  return {
    method: payload.method,
  };
}

export function stepUpErrorResponse(error: StepUpRequiredError | StepUpFailedError | StepUpUnavailableError) {
  return jsonError({
    status: error.status,
    code: error.code,
    message: error.message,
    extra: error instanceof StepUpRequiredError ? { availableMethods: error.methods } : undefined,
  });
}
