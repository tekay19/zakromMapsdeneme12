import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { jsonError } from "@/lib/api/responses";
import { logAuditEvent } from "@/lib/auth/audit";
import { issueEmailOtp, OtpRateLimitError, verifyEmailOtp } from "@/lib/auth/email-otp";
import { decryptSecret } from "@/lib/auth/encryption";
import { verifyPassword } from "@/lib/auth/password";
import { countRemainingRecoveryCodes, verifyRecoveryCode } from "@/lib/auth/recovery-code";
import { verifyTotp } from "@/lib/auth/totp";
import { hasEnabledTwoFactor } from "@/lib/auth/two-factor";
import { prisma } from "@/lib/prisma";

export const USER_STEP_UP_COOKIE_NAME = "zakrom.user.stepup";
const USER_STEP_UP_TTL_MS = Math.max(
  60_000,
  Number(process.env.USER_STEP_UP_TTL_MS || 10 * 60 * 1000)
);

export const USER_STEP_UP_SECONDARY_METHODS = ["totp", "email", "recovery_code"] as const;
export const USER_STEP_UP_METHODS = ["password", ...USER_STEP_UP_SECONDARY_METHODS] as const;

export type UserStepUpSecondaryMethod = (typeof USER_STEP_UP_SECONDARY_METHODS)[number];
export type UserStepUpMethod = (typeof USER_STEP_UP_METHODS)[number];

export const USER_CRITICAL_ACTIONS = [
  "password_change",
  "email_change",
  "account_delete",
  "two_factor_email_toggle",
  "two_factor_totp_setup",
  "two_factor_totp_verify",
  "two_factor_totp_disable",
  "recovery_codes_regenerate",
] as const;

export type UserCriticalAction = (typeof USER_CRITICAL_ACTIONS)[number];

type UserRecord = {
  email: string | null;
  passwordHash: string | null;
  twoFactorEnabled: boolean;
  twoFactorEmailEnabled: boolean;
  twoFactorTotpEnabled: boolean;
  totpSecretEnc: string | null;
  sessionNonce: string;
};

export type UserStepUpPayload = {
  password?: string;
  method?: UserStepUpSecondaryMethod;
  value?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function trimString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeSecondaryMethod(value: unknown): UserStepUpSecondaryMethod | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  return USER_STEP_UP_SECONDARY_METHODS.includes(value as UserStepUpSecondaryMethod)
    ? (value as UserStepUpSecondaryMethod)
    : undefined;
}

function isSecureRequest(request: Request) {
  return request.headers.get("x-forwarded-proto") === "https" || process.env.NODE_ENV === "production";
}

function resolveSessionMethodLabel(passwordUsed: boolean, method: UserStepUpSecondaryMethod | null) {
  if (passwordUsed && method) {
    return `password+${method}`;
  }

  if (passwordUsed) {
    return "password";
  }

  return method ?? "password";
}

function buildRequirements(user: UserRecord, hasRecoveryCodes: boolean) {
  const secondaryMethods: UserStepUpSecondaryMethod[] = [];

  if (user.twoFactorTotpEnabled && user.totpSecretEnc) {
    secondaryMethods.push("totp");
    if (hasRecoveryCodes) {
      secondaryMethods.push("recovery_code");
    }
  }

  if (user.email) {
    secondaryMethods.push("email");
  }

  return {
    requiresPassword: Boolean(user.passwordHash),
    requiresSecondaryFactor: hasEnabledTwoFactor(user) || !user.passwordHash,
    availableMethods: [
      ...(user.passwordHash ? (["password"] as UserStepUpMethod[]) : []),
      ...secondaryMethods,
    ] as UserStepUpMethod[],
    secondaryMethods,
  };
}

async function readActiveUserStepUpSession(userId: string, sessionNonce: string) {
  let sessionId: string | undefined;
  try {
    const cookieStore = await cookies();
    sessionId = cookieStore.get(USER_STEP_UP_COOKIE_NAME)?.value;
  } catch {
    return null;
  }

  if (!sessionId) {
    return null;
  }

  const session = await prisma.userStepUpSession.findUnique({
    where: { id: sessionId },
  });

  if (!session) {
    return null;
  }

  if (
    session.userId !== userId ||
    session.sessionNonce !== sessionNonce ||
    session.expiresAt <= new Date()
  ) {
    return null;
  }

  return session;
}

async function createUserStepUpSession(userId: string, sessionNonce: string, lastAction: UserCriticalAction, method: string) {
  await prisma.userStepUpSession.deleteMany({
    where: {
      OR: [
        { userId },
        { expiresAt: { lte: new Date() } },
      ],
    },
  });

  return prisma.userStepUpSession.create({
    data: {
      userId,
      sessionNonce,
      lastAction,
      method,
      expiresAt: new Date(Date.now() + USER_STEP_UP_TTL_MS),
    },
  });
}

async function verifySecondaryFactor(args: {
  userId: string;
  user: UserRecord;
  value: string;
  requestedMethod?: UserStepUpSecondaryMethod;
  availableMethods: readonly UserStepUpSecondaryMethod[];
}) {
  const { userId, user, value, requestedMethod, availableMethods } = args;
  const verificationOrder = requestedMethod
    ? [requestedMethod]
    : availableMethods;

  for (const method of verificationOrder) {
    if (!availableMethods.includes(method)) {
      continue;
    }

    if (method === "totp" && user.twoFactorTotpEnabled && user.totpSecretEnc) {
      try {
        const secret = decryptSecret(user.totpSecretEnc);
        if (verifyTotp(value, secret)) {
          return method;
        }
      } catch {
        // keep trying fallback methods
      }
      continue;
    }

    if (method === "email" && user.email) {
      const valid = await verifyEmailOtp(userId, value, "STEP_UP");
      if (valid) {
        return method;
      }
      continue;
    }

    if (method === "recovery_code") {
      const valid = await verifyRecoveryCode(userId, value);
      if (valid) {
        return method;
      }
    }
  }

  return null;
}

export class UserStepUpRequiredError extends Error {
  public readonly status = 428;
  public readonly code = "STEP_UP_REQUIRED";

  constructor(
    public readonly challenge: {
      availableMethods: readonly UserStepUpMethod[];
      secondaryMethods: readonly UserStepUpSecondaryMethod[];
      requiresPassword: boolean;
      requiresSecondaryFactor: boolean;
      emailSent: boolean;
    }
  ) {
    super("Bu islem icin ek dogrulama zorunludur.");
    this.name = "UserStepUpRequiredError";
  }
}

export class UserStepUpFailedError extends Error {
  public readonly status = 401;
  public readonly code = "STEP_UP_FAILED";

  constructor(message = "Ek dogrulama basarisiz.") {
    super(message);
    this.name = "UserStepUpFailedError";
  }
}

export class UserStepUpUnavailableError extends Error {
  public readonly status = 403;
  public readonly code = "STEP_UP_UNAVAILABLE";

  constructor(message = "Bu islem icin kullanilabilir ek dogrulama yontemi bulunamadi.") {
    super(message);
    this.name = "UserStepUpUnavailableError";
  }
}

export class UserStepUpRateLimitedError extends Error {
  public readonly status = 429;

  constructor(
    message = "Cok fazla ek dogrulama denemesi. Lutfen biraz sonra tekrar deneyin.",
    public readonly retryAfter?: number,
    public readonly code = "STEP_UP_RATE_LIMITED"
  ) {
    super(message);
    this.name = "UserStepUpRateLimitedError";
  }
}

export function extractUserStepUpPayload(rawBody: unknown): UserStepUpPayload | null {
  if (!isRecord(rawBody)) {
    return null;
  }

  const nested = isRecord(rawBody.stepUp) ? rawBody.stepUp : rawBody;
  const password = trimString(nested.password);
  const recoveryCode = trimString(nested.recoveryCode);
  const directOtp = trimString(nested.otp ?? nested.code ?? nested.totpCode ?? nested.value);
  const explicitMethod = normalizeSecondaryMethod(nested.method);

  const payload: UserStepUpPayload = {};
  if (password) {
    payload.password = password;
  }

  if (explicitMethod) {
    payload.method = explicitMethod;
  } else if (recoveryCode) {
    payload.method = "recovery_code";
  }

  const value = recoveryCode || directOtp;
  if (value) {
    payload.value = value;
  }

  return payload.password || payload.value || payload.method ? payload : null;
}

export async function requireUserStepUp(options: {
  userId: string;
  action: UserCriticalAction;
  payload: UserStepUpPayload | null;
  request: Request;
  reuseActiveSession?: boolean;
  preferEmailChallenge?: boolean;
}) {
  const {
    userId,
    action,
    payload,
    request,
    reuseActiveSession = true,
    preferEmailChallenge = true,
  } = options;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      passwordHash: true,
      twoFactorEnabled: true,
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: true,
      totpSecretEnc: true,
      sessionNonce: true,
    },
  });

  if (!user) {
    throw new UserStepUpFailedError("Kullanici bulunamadi.");
  }

  if (reuseActiveSession) {
    const activeSession = await readActiveUserStepUpSession(userId, user.sessionNonce);
    if (activeSession) {
      return {
        reusedSession: true,
        sessionId: activeSession.id,
        method: activeSession.method,
      };
    }
  }

  const hasRecoveryCodes = user.twoFactorTotpEnabled
    ? (await countRemainingRecoveryCodes(userId)) > 0
    : false;
  const requirements = buildRequirements(user, hasRecoveryCodes);

  if (
    (!requirements.requiresPassword || payload?.password) &&
    (!requirements.requiresSecondaryFactor || payload?.value)
  ) {
    let passwordUsed = false;

    if (requirements.requiresPassword && user.passwordHash) {
      const isValid = await verifyPassword(payload!.password!, user.passwordHash);
      if (!isValid) {
        await logAuditEvent({
          userId,
          action: "USER_STEP_UP_FAILED",
          ip: request.headers.get("x-forwarded-for"),
          userAgent: request.headers.get("user-agent"),
          route: new URL(request.url).pathname,
          metadata: { stepUpAction: action, reason: "password" },
        });
        throw new UserStepUpFailedError("Mevcut sifre dogrulanamadi.");
      }
      passwordUsed = true;
    }

    let verifiedSecondaryMethod: UserStepUpSecondaryMethod | null = null;
    if (requirements.requiresSecondaryFactor) {
      try {
        verifiedSecondaryMethod = await verifySecondaryFactor({
          userId,
          user,
          value: payload!.value!,
          requestedMethod: payload?.method,
          availableMethods: requirements.secondaryMethods,
        });
      } catch (error) {
        if (error instanceof OtpRateLimitError) {
          throw new UserStepUpRateLimitedError(error.message, error.retryAfter, error.code);
        }
        throw error;
      }

      if (!verifiedSecondaryMethod) {
        await logAuditEvent({
          userId,
          action: "USER_STEP_UP_FAILED",
          ip: request.headers.get("x-forwarded-for"),
          userAgent: request.headers.get("user-agent"),
          route: new URL(request.url).pathname,
          metadata: {
            stepUpAction: action,
            reason: payload?.method || "secondary_factor",
          },
        });
        throw new UserStepUpFailedError("Ikinci dogrulama basarisiz.");
      }
    }

    const session = await createUserStepUpSession(
      userId,
      user.sessionNonce,
      action,
      resolveSessionMethodLabel(passwordUsed, verifiedSecondaryMethod)
    );

    await logAuditEvent({
      userId,
      action: "USER_STEP_UP_SUCCEEDED",
      ip: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
      route: new URL(request.url).pathname,
      metadata: {
        stepUpAction: action,
        method: session.method,
      },
    });

    return {
      reusedSession: false,
      sessionId: session.id,
      method: session.method,
    };
  }

  if (requirements.availableMethods.length === 0) {
    throw new UserStepUpUnavailableError();
  }

  let emailSent = false;
  if (
    preferEmailChallenge &&
    requirements.requiresSecondaryFactor &&
    !payload?.value &&
    requirements.secondaryMethods.includes("email") &&
    user.email
  ) {
    try {
      await issueEmailOtp(userId, user.email, 10, "STEP_UP");
    } catch (error) {
      if (error instanceof OtpRateLimitError) {
        throw new UserStepUpRateLimitedError(error.message, error.retryAfter, error.code);
      }
      throw error;
    }
    emailSent = true;
  }

  throw new UserStepUpRequiredError({
    availableMethods: requirements.availableMethods,
    secondaryMethods: requirements.secondaryMethods,
    requiresPassword: requirements.requiresPassword,
    requiresSecondaryFactor: requirements.requiresSecondaryFactor,
    emailSent,
  });
}

export function applyUserStepUpSession(response: NextResponse, request: Request, sessionId: string) {
  response.cookies.set({
    name: USER_STEP_UP_COOKIE_NAME,
    value: sessionId,
    httpOnly: true,
    sameSite: "strict",
    secure: isSecureRequest(request),
    path: "/",
    expires: new Date(Date.now() + USER_STEP_UP_TTL_MS),
  });
}

export async function clearUserStepUpSession(userId?: string) {
  if (userId) {
    await prisma.userStepUpSession.deleteMany({
      where: { userId },
    });
  }
}

export function clearUserStepUpCookie(response: NextResponse) {
  response.cookies.delete(USER_STEP_UP_COOKIE_NAME);
}

export function userStepUpErrorResponse(
  error: UserStepUpRequiredError | UserStepUpFailedError | UserStepUpUnavailableError | UserStepUpRateLimitedError
) {
  return jsonError({
    status: error.status,
    code: error.code,
    message: error.message,
    headers:
      error instanceof UserStepUpRateLimitedError && error.retryAfter !== undefined
        ? { "Retry-After": String(error.retryAfter) }
        : undefined,
    extra:
      error instanceof UserStepUpRequiredError
        ? {
            availableMethods: error.challenge.availableMethods,
            secondaryMethods: error.challenge.secondaryMethods,
            requiresPassword: error.challenge.requiresPassword,
            requiresSecondaryFactor: error.challenge.requiresSecondaryFactor,
            emailSent: error.challenge.emailSent,
          }
        : undefined,
  });
}
