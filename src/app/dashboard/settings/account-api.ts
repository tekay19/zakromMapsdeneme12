export type SettingsTab = "general" | "security" | "billing" | "api";

export type TwoFactorMethod = "email" | "totp";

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
}

export interface TotpSetupPayload {
  secret: string;
  otpauthUrl: string;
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

function isSettingsTab(value: string | null): value is SettingsTab {
  return value === "general" || value === "security" || value === "billing" || value === "api";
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
  if (isSettingsTab(tab)) {
    return tab;
  }

  return "general";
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
    if (item === "email" || item === "totp") {
      methods.push(item);
    }
  }
  return methods;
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
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
};

export async function fetchAccountProfile(): Promise<AccountProfile> {
  const data = await requestJson<ProfileResponse>(
    "/api/account/profile",
    { method: "GET", cache: "no-store" },
    "Profil bilgileri yuklenemedi."
  );

  if (!data.profile) {
    throw new AccountApiError("Profil bilgileri yuklenemedi.", 500, data);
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
    "Profil guncellenemedi."
  );
}

export async function changeAccountPassword(currentPassword: string, newPassword: string): Promise<void> {
  const body = JSON.stringify({ currentPassword, newPassword });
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
    "Sifre guncellenemedi."
  );
}

export async function setEmailTwoFactor(enabled: boolean): Promise<void> {
  await requestJson<BasicResponse>(
    "/api/account/2fa/email",
    {
      method: "POST",
      body: JSON.stringify({ enabled }),
    },
    "2FA ayari guncellenemedi."
  );
}

export async function setupTotp(): Promise<TotpSetupPayload> {
  const data = await requestJson<TotpSetupResponse>(
    "/api/account/2fa/totp/setup",
    { method: "POST" },
    "Authenticator kurulumu baslatilamadi."
  );

  return {
    secret: data.secret,
    otpauthUrl: data.otpauthUrl,
    qrDataUrl: data.qrDataUrl,
  };
}

export async function verifyTotpCode(secret: string, code: string): Promise<void> {
  await requestJson<BasicResponse>(
    "/api/account/2fa/totp/verify",
    {
      method: "POST",
      body: JSON.stringify({ secret, code }),
    },
    "Authenticator kodu dogrulanamadi."
  );
}

export async function disableTotp(): Promise<void> {
  await requestJson<BasicResponse>(
    "/api/account/2fa/totp/disable",
    { method: "POST" },
    "Authenticator devre disi birakilamadi."
  );
}

export async function requestEmailChange(args: {
  newEmail: string;
  password?: string;
  otp?: string;
}): Promise<TwoFactorChallengeResult> {
  const data = await requestJson<BasicResponse>(
    "/api/account/email/change",
    {
      method: "POST",
      body: JSON.stringify({
        newEmail: args.newEmail,
        password: args.password,
        otp: args.otp,
      }),
    },
    "E-posta degistirme islemi basarisiz."
  );

  const requiresTwoFactor = Boolean(data.requiresTwoFactor);
  return {
    requiresTwoFactor,
    methods: normalizeMethods(data.methods),
    message: normalizeApiMessage(
      data,
      requiresTwoFactor
        ? "Dogrulama kodu gerekli."
        : "Yeni e-posta adresinize dogrulama baglantisi gonderildi."
    ),
  };
}

export async function requestAccountDeletion(args: {
  confirm: string;
  password?: string;
  otp?: string;
}): Promise<TwoFactorChallengeResult> {
  const body = JSON.stringify({
    confirm: args.confirm,
    password: args.password,
    otp: args.otp,
  });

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
    "Hesap silme islemi basarisiz."
  );

  const requiresTwoFactor = Boolean(data.requiresTwoFactor);
  return {
    requiresTwoFactor,
    methods: normalizeMethods(data.methods),
    message: normalizeApiMessage(
      data,
      requiresTwoFactor
        ? "Dogrulama kodu gerekli."
        : "Hesap silme islemi tamamlandi."
    ),
  };
}
