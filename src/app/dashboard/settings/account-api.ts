export type SettingsTab = "general" | "security" | "billing";

export type TwoFactorMethod = "email" | "totp" | "recovery_code";
export type UserStepUpMethod = "password" | "email" | "totp" | "recovery_code";
export type UserStepUpSecondaryMethod = Exclude<UserStepUpMethod, "password">;

export type AccountStepUpChallenge = {
  availableMethods: UserStepUpMethod[];
  secondaryMethods: UserStepUpSecondaryMethod[];
  requiresPassword: boolean;
  requiresSecondaryFactor: boolean;
  emailSent: boolean;
};

export type AccountStepUpSubmission = {
  password?: string;
  method?: UserStepUpSecondaryMethod;
  value?: string;
};

export interface AccountSecurityEvent {
  id: string;
  action: string;
  createdAt: string;
  ip: string | null;
  metadata: unknown;
}

type SearchParamsLike = {
  get: (key: string) => string | null;
};

export interface AccountProfile {
  name: string | null;
  email: string | null;
  emailVerified: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  twoFactorEnabled: boolean;
  twoFactorEmailEnabled: boolean;
  twoFactorTotpEnabled: boolean;
  hasPassword: boolean;
  recoveryCodesRemaining: number;
  recentSecurityEvents: AccountSecurityEvent[];
}

export interface TotpSetupPayload {
  secret?: string;
  otpauthUrl?: string;
  qrDataUrl: string;
}

export interface TwoFactorChallengeResult {
  requiresTwoFactor: boolean;
  methods: TwoFactorMethod[];
  message: string;
}

export class AccountApiError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "AccountApiError";
    this.status = status;
    this.payload = payload;
  }
}

export class AccountStepUpRequiredError extends AccountApiError {
  challenge: AccountStepUpChallenge;

  constructor(message: string, status: number, payload: unknown, challenge: AccountStepUpChallenge) {
    super(message, status, payload);
    this.name = "AccountStepUpRequiredError";
    this.challenge = challenge;
  }
}

function isSettingsTab(value: string | null): value is SettingsTab {
  return value === "general" || value === "security" || value === "billing";
}

export function resolveInitialSettingsTab(searchParams: SearchParamsLike): SettingsTab {
  const success = searchParams.get("success");
  const canceled = searchParams.get("canceled");
  const topup = searchParams.get("topup");
  const upgrade = searchParams.get("upgrade");

  if (success === "true" || canceled === "true" || topup !== null || upgrade !== null) {
    return "billing";
  }

  const tab = searchParams.get("tab");
  if (tab === "api") {
    return "billing";
  }
  if (isSettingsTab(tab)) {
    return tab;
  }

  return "general";
}

export function buildSettingsTabUrl(pathname: string, search: string, nextTab: SettingsTab): string {
  const nextParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (nextTab === "general") {
    nextParams.delete("tab");
  } else {
    nextParams.set("tab", nextTab);
  }

  return nextParams.size > 0 ? `${pathname}?${nextParams.toString()}` : pathname;
}

export function normalizeApiMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }

  const maybeMessage = (payload as { message?: unknown }).message;
  if (typeof maybeMessage === "string" && maybeMessage.trim().length > 0) {
    return maybeMessage;
  }

  const maybeError = (payload as { error?: unknown }).error;
  if (typeof maybeError === "string" && maybeError.trim().length > 0) {
    return maybeError;
  }

  return fallback;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function normalizeMethods(value: unknown): TwoFactorMethod[] {
  if (!Array.isArray(value)) return [];

  const methods: TwoFactorMethod[] = [];
  for (const item of value) {
    if (item === "email" || item === "totp" || item === "recovery_code") {
      methods.push(item);
    }
  }
  return methods;
}

function normalizeStepUpMethods(value: unknown): UserStepUpMethod[] {
  if (!Array.isArray(value)) return [];

  const methods: UserStepUpMethod[] = [];
  for (const item of value) {
    if (item === "password" || item === "email" || item === "totp" || item === "recovery_code") {
      methods.push(item);
    }
  }
  return methods;
}

function normalizeSecondaryMethods(value: unknown): UserStepUpSecondaryMethod[] {
  return normalizeStepUpMethods(value).filter((method): method is UserStepUpSecondaryMethod => method !== "password");
}

function parseStepUpChallenge(payload: unknown): AccountStepUpChallenge | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  return {
    availableMethods: normalizeStepUpMethods((payload as { availableMethods?: unknown }).availableMethods),
    secondaryMethods: normalizeSecondaryMethods((payload as { secondaryMethods?: unknown }).secondaryMethods),
    requiresPassword: Boolean((payload as { requiresPassword?: unknown }).requiresPassword),
    requiresSecondaryFactor: Boolean((payload as { requiresSecondaryFactor?: unknown }).requiresSecondaryFactor),
    emailSent: Boolean((payload as { emailSent?: unknown }).emailSent),
  };
}

function withStepUp<T extends Record<string, unknown>>(body: T, stepUp?: AccountStepUpSubmission) {
  if (!stepUp) {
    return body;
  }

  return {
    ...body,
    stepUp: {
      ...(stepUp.password ? { password: stepUp.password } : {}),
      ...(stepUp.method ? { method: stepUp.method } : {}),
      ...(stepUp.value ? { value: stepUp.value } : {}),
    },
  };
}

async function requestJson<T>(
  url: string,
  init: RequestInit,
  errorFallback: string
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });

  const payload = await readJson(response);
  if (!response.ok) {
    const challenge = parseStepUpChallenge(payload);
    if (response.status === 428 && challenge) {
      throw new AccountStepUpRequiredError(
        normalizeApiMessage(payload, "Additional verification is required."),
        response.status,
        payload,
        challenge
      );
    }
    throw new AccountApiError(normalizeApiMessage(payload, errorFallback), response.status, payload);
  }

  return (payload || {}) as T;
}

async function requestJsonWithMethodFallback<T>(
  url: string,
  primaryInit: RequestInit,
  fallbackInit: RequestInit,
  errorFallback: string
): Promise<T> {
  try {
    return await requestJson<T>(url, primaryInit, errorFallback);
  } catch (error) {
    if (!(error instanceof AccountApiError)) {
      throw error;
    }

    if (error.status !== 405) {
      throw error;
    }

    return requestJson<T>(url, fallbackInit, errorFallback);
  }
}

type ProfileResponse = {
  ok: boolean;
  profile: AccountProfile;
};

type BasicResponse = {
  ok: boolean;
  message?: string;
  error?: string;
  enabled?: boolean;
  requiresTwoFactor?: boolean;
  methods?: unknown;
};

type TotpSetupResponse = {
  ok: boolean;
  secret?: string;
  otpauthUrl?: string;
  qrDataUrl: string;
};

export async function fetchAccountProfile(): Promise<AccountProfile> {
  const data = await requestJson<ProfileResponse>(
    "/api/account/profile",
    { method: "GET", cache: "no-store" },
    "Profile details could not be loaded."
  );

  if (!data.profile) {
    throw new AccountApiError("Profile details could not be loaded.", 500, data);
  }

  return data.profile;
}

export async function updateAccountName(name: string): Promise<void> {
  await requestJson<BasicResponse>(
    "/api/account/profile",
    {
      method: "PATCH",
      body: JSON.stringify({ name }),
    },
    "Profile could not be updated."
  );
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
  stepUp?: AccountStepUpSubmission
): Promise<void> {
  const body = JSON.stringify(withStepUp({ currentPassword, newPassword }, stepUp));
  await requestJsonWithMethodFallback<BasicResponse>(
    "/api/account/password",
    {
      method: "PUT",
      body,
    },
    {
      method: "POST",
      body,
    },
    "Password could not be updated."
  );
}

export async function setEmailTwoFactor(enabled: boolean, stepUp?: AccountStepUpSubmission): Promise<void> {
  await requestJson<BasicResponse>(
    "/api/account/2fa/email",
    {
      method: "POST",
      body: JSON.stringify(withStepUp({ enabled }, stepUp)),
    },
    "2FA setting could not be updated."
  );
}

export async function setupTotp(stepUp?: AccountStepUpSubmission): Promise<TotpSetupPayload> {
  const data = await requestJson<TotpSetupResponse>(
    "/api/account/2fa/totp/setup",
    {
      method: "POST",
      body: JSON.stringify(withStepUp({}, stepUp)),
    },
    "Authenticator setup could not be started."
  );

  return {
    secret: data.secret ?? "",
    otpauthUrl: data.otpauthUrl ?? "",
    qrDataUrl: data.qrDataUrl,
  };
}

export async function verifyTotpCode(
  secret: string,
  code: string,
  stepUp?: AccountStepUpSubmission
): Promise<string[]> {
  const data = await requestJson<BasicResponse & { recoveryCodes?: string[] }>(
    "/api/account/2fa/totp/verify",
    {
      method: "POST",
      body: JSON.stringify(withStepUp({ secret, code }, stepUp)),
    },
    "Authenticator code could not be verified."
  );

  return Array.isArray(data.recoveryCodes) ? data.recoveryCodes : [];
}

export async function disableTotp(stepUp?: AccountStepUpSubmission): Promise<void> {
  await requestJson<BasicResponse>(
    "/api/account/2fa/totp/disable",
    {
      method: "POST",
      body: JSON.stringify(withStepUp({}, stepUp)),
    },
    "Authenticator could not be disabled."
  );
}

export async function requestEmailChange(args: {
  newEmail: string;
  password?: string;
  otp?: string;
  stepUp?: AccountStepUpSubmission;
}): Promise<TwoFactorChallengeResult> {
  const data = await requestJson<BasicResponse>(
    "/api/account/email/change",
    {
      method: "POST",
      body: JSON.stringify(
        withStepUp(
          {
            newEmail: args.newEmail,
            password: args.password,
            otp: args.otp,
          },
          args.stepUp
        )
      ),
    },
    "Email change failed."
  );

  const requiresTwoFactor = Boolean(data.requiresTwoFactor);
  return {
    requiresTwoFactor,
    methods: normalizeMethods(data.methods),
    message: normalizeApiMessage(
      data,
      requiresTwoFactor
        ? "A verification code is required."
        : "A verification link was sent to your new email address."
    ),
  };
}

export async function requestAccountDeletion(args: {
  confirm: string;
  password?: string;
  otp?: string;
  stepUp?: AccountStepUpSubmission;
}): Promise<TwoFactorChallengeResult> {
  const body = JSON.stringify(
    withStepUp(
      {
        confirm: args.confirm,
        password: args.password,
        otp: args.otp,
      },
      args.stepUp
    )
  );

  const data = await requestJsonWithMethodFallback<BasicResponse>(
    "/api/account/delete",
    {
      method: "DELETE",
      body,
    },
    {
      method: "POST",
      body,
    },
    "Account deletion failed."
  );

  const requiresTwoFactor = Boolean(data.requiresTwoFactor);
  return {
    requiresTwoFactor,
    methods: normalizeMethods(data.methods),
    message: normalizeApiMessage(
      data,
      requiresTwoFactor
        ? "A verification code is required."
        : "Account deletion completed."
    ),
  };
}

export async function regenerateRecoveryCodes(stepUp?: AccountStepUpSubmission): Promise<string[]> {
  const data = await requestJson<{ ok: boolean; recoveryCodes?: string[] }>(
    "/api/account/2fa/recovery-codes",
    {
      method: "POST",
      body: JSON.stringify(withStepUp({}, stepUp)),
    },
    "Recovery codes could not be regenerated."
  );

  return Array.isArray(data.recoveryCodes) ? data.recoveryCodes : [];
}

