import "dotenv/config";

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { URL } from "node:url";

import { authenticator } from "otplib";
import { PLANS, type SubscriptionTier } from "../src/lib/plans";

type CheckoutTier = "STARTER" | "PRO" | "BUSINESS";
type SearchMode = "skip" | "live";

type SmokeUserConfig = {
  label: string;
  email: string;
  password: string;
  totpSecret: string;
  checkoutTier: CheckoutTier;
};

type LoginConfig = {
  email: string;
  password: string;
  totpSecret: string;
};

type SmokeConfig = {
  baseUrl: string;
  admin: LoginConfig;
  adminTargets: {
    creditTargetEmail: string | null;
    roleTargetEmail: string | null;
    banTargetEmail: string | null;
    includeBanRoundTrip: boolean;
  };
  billingUsers: SmokeUserConfig[];
  search: {
    mode: SearchMode;
    userLabel: string | null;
    city: string | null;
    keyword: string | null;
    deepSearch: boolean;
    timeoutMs: number;
    expectCreditDecrease: boolean;
  };
  reportPath: string;
};

type CookieEntry = {
  value: string;
  secure: boolean;
  path: string;
};

type ResponseSnapshot = {
  status: number;
  durationMs: number;
  text: string;
  json: any | null;
  headers: Headers;
};

type CheckRecord = {
  name: string;
  ok: boolean;
  skipped?: boolean;
  status?: number;
  durationMs?: number;
  details?: unknown;
  warning?: string;
};

type SectionReport = {
  name: string;
  ok: boolean;
  checks: CheckRecord[];
};

type AdminUserSummary = {
  id: string;
  email: string;
  role: string;
  credits: number;
  subscriptionTier: string;
  banned: boolean;
  twoFactorEnabled?: boolean;
  twoFactorEmailEnabled?: boolean;
  twoFactorTotpEnabled?: boolean;
};

type SmokeReport = {
  startedAt: string;
  finishedAt?: string;
  baseUrl: string;
  searchMode: SearchMode;
  billingUsers: string[];
  sections: SectionReport[];
};

type SmokeContext = {
  adminSession: HttpSession | null;
  adminUsersByEmail: Map<string, AdminUserSummary>;
  userSessions: Map<string, HttpSession>;
};

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function parseBoolean(value: string | undefined, fallback = false) {
  if (value == null) return fallback;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return fallback;
  return ["1", "true", "yes", "on"].includes(normalized);
}

function parseNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseJson<T>(value: string, label: string): T {
  try {
    return JSON.parse(value) as T;
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${(error as Error).message}`);
  }
}

function resolveBillingUsers(): SmokeUserConfig[] {
  const json = process.env.SMOKE_BILLING_USERS_JSON?.trim();
  if (json) {
    const parsed = parseJson<SmokeUserConfig[]>(json, "SMOKE_BILLING_USERS_JSON");
    invariant(Array.isArray(parsed) && parsed.length > 0, "SMOKE_BILLING_USERS_JSON must contain at least one user");
    return parsed;
  }

  const presets: Array<{ label: string; prefix: string; checkoutTier: CheckoutTier }> = [
    { label: "STARTER", prefix: "SMOKE_STARTER", checkoutTier: "PRO" },
    { label: "PRO", prefix: "SMOKE_PRO", checkoutTier: "BUSINESS" },
    { label: "BUSINESS", prefix: "SMOKE_BUSINESS", checkoutTier: "BUSINESS" },
  ];

  const users = presets
    .map((preset) => {
      const email = process.env[`${preset.prefix}_EMAIL`]?.trim() || "";
      const password = process.env[`${preset.prefix}_PASSWORD`]?.trim() || "";
      const totpSecret = process.env[`${preset.prefix}_TOTP_SECRET`]?.trim() || "";
      if (!email || !password || !totpSecret) return null;
      return {
        label: preset.label,
        email,
        password,
        totpSecret,
        checkoutTier: preset.checkoutTier,
      } satisfies SmokeUserConfig;
    })
    .filter((user): user is SmokeUserConfig => Boolean(user));

  invariant(users.length > 0, "Provide billing users via SMOKE_BILLING_USERS_JSON or SMOKE_<TIER>_* env vars");
  return users;
}

function resolveConfig(): SmokeConfig {
  const billingUsers = resolveBillingUsers();
  const baseUrl = (process.env.SMOKE_BASE_URL || "http://127.0.0.1:3001").trim().replace(/\/+$/, "");
  const reportPath = process.env.SMOKE_REPORT_PATH?.trim()
    || path.join(process.cwd(), "tmp", "smoke", "admin-billing-search-report.json");

  const adminEmail = process.env.SMOKE_ADMIN_EMAIL?.trim() || "";
  const adminPassword = process.env.SMOKE_ADMIN_PASSWORD?.trim() || "";
  const adminTotpSecret = process.env.SMOKE_ADMIN_TOTP_SECRET?.trim() || "";
  invariant(adminEmail && adminPassword && adminTotpSecret, "SMOKE_ADMIN_EMAIL/PASSWORD/TOTP_SECRET are required");

  const searchModeRaw = (process.env.SMOKE_SEARCH_MODE || "skip").trim().toLowerCase();
  const searchMode: SearchMode = searchModeRaw === "live" ? "live" : "skip";

  const config: SmokeConfig = {
    baseUrl,
    admin: {
      email: adminEmail,
      password: adminPassword,
      totpSecret: adminTotpSecret,
    },
    adminTargets: {
      creditTargetEmail:
        process.env.SMOKE_ADMIN_CREDIT_TARGET_EMAIL?.trim()
        || billingUsers[0]?.email
        || null,
      roleTargetEmail: process.env.SMOKE_ADMIN_ROLE_TARGET_EMAIL?.trim() || null,
      banTargetEmail: process.env.SMOKE_ADMIN_BAN_TARGET_EMAIL?.trim() || null,
      includeBanRoundTrip: parseBoolean(process.env.SMOKE_ADMIN_INCLUDE_BAN_ROUNDTRIP, false),
    },
    billingUsers,
    search: {
      mode: searchMode,
      userLabel: process.env.SMOKE_SEARCH_USER_LABEL?.trim() || "BUSINESS",
      city: process.env.SMOKE_SEARCH_CITY?.trim() || null,
      keyword: process.env.SMOKE_SEARCH_KEYWORD?.trim() || null,
      deepSearch: parseBoolean(process.env.SMOKE_SEARCH_DEEP, false),
      timeoutMs: parseNumber(process.env.SMOKE_SEARCH_TIMEOUT_MS, 90_000),
      expectCreditDecrease: parseBoolean(process.env.SMOKE_SEARCH_EXPECT_CREDIT_DECREASE, false),
    },
    reportPath,
  };

  if (config.search.mode === "live") {
    invariant(config.search.city, "SMOKE_SEARCH_CITY is required when SMOKE_SEARCH_MODE=live");
    invariant(config.search.keyword, "SMOKE_SEARCH_KEYWORD is required when SMOKE_SEARCH_MODE=live");
    invariant(
      billingUsers.some((user) => user.label === config.search.userLabel),
      `SMOKE_SEARCH_USER_LABEL=${config.search.userLabel} does not match a configured billing user`
    );
  }

  return config;
}

class CookieJar {
  private readonly cookies = new Map<string, CookieEntry>();

  captureFromResponse(response: Response) {
    for (const header of extractSetCookieHeaders(response.headers)) {
      const parts = header.split(";").map((part) => part.trim()).filter(Boolean);
      const [nameValue, ...attributes] = parts;
      if (!nameValue) continue;

      const separatorIndex = nameValue.indexOf("=");
      if (separatorIndex <= 0) continue;

      const name = nameValue.slice(0, separatorIndex).trim();
      const value = nameValue.slice(separatorIndex + 1).trim();
      if (!name) continue;

      const pathAttr = attributes.find((part) => /^path=/i.test(part));
      const secure = attributes.some((part) => part.toLowerCase() === "secure");
      const cookiePath = pathAttr ? pathAttr.slice(pathAttr.indexOf("=") + 1).trim() || "/" : "/";

      this.cookies.set(name, {
        value,
        secure,
        path: cookiePath,
      });
    }
  }

  get(name: string) {
    return this.cookies.get(name)?.value || null;
  }

  buildHeader(url: string) {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === "https:";
    const cookiePairs: string[] = [];

    for (const [name, cookie] of this.cookies.entries()) {
      if (cookie.secure && !isHttps) continue;
      if (!parsed.pathname.startsWith(cookie.path)) continue;
      cookiePairs.push(`${name}=${cookie.value}`);
    }

    return cookiePairs.join("; ");
  }

  snapshot() {
    return Array.from(this.cookies.entries()).reduce<Record<string, string>>((acc, [name, cookie]) => {
      acc[name] = cookie.value;
      return acc;
    }, {});
  }
}

function extractSetCookieHeaders(headers: Headers) {
  const withSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withSetCookie.getSetCookie === "function") {
    return withSetCookie.getSetCookie();
  }

  const joined = headers.get("set-cookie");
  if (!joined) return [];
  return joined.split(/,(?=[^;,]+=)/g);
}

function normalizeAdminUsers(users: unknown): Map<string, AdminUserSummary> {
  invariant(Array.isArray(users), "Admin users payload is invalid");

  return new Map(
    users.map((user) => {
      const normalized = user as AdminUserSummary;
      return [String(normalized.email), normalized];
    })
  );
}

class HttpSession {
  readonly jar = new CookieJar();

  constructor(private readonly baseUrl: string, private readonly userAgent: string) {}

  get origin() {
    return this.baseUrl;
  }

  async request(pathname: string, init: {
    method?: string;
    headers?: Record<string, string>;
    json?: unknown;
    redirect?: RequestRedirect;
  } = {}): Promise<ResponseSnapshot> {
    const url = new URL(pathname, `${this.baseUrl}/`).toString();
    const headers = new Headers(init.headers || {});

    headers.set("user-agent", this.userAgent);
    headers.set("accept", headers.get("accept") || "application/json");

    if (init.json !== undefined) {
      headers.set("content-type", headers.get("content-type") || "application/json");
    }

    const cookieHeader = this.jar.buildHeader(url);
    if (cookieHeader) {
      headers.set("cookie", cookieHeader);
    }

    const startedAt = Date.now();
    const response = await fetch(url, {
      method: init.method || (init.json === undefined ? "GET" : "POST"),
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      redirect: init.redirect || "manual",
    });
    const durationMs = Date.now() - startedAt;

    this.jar.captureFromResponse(response);

    const text = await response.text();
    let json: any | null = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    return {
      status: response.status,
      durationMs,
      text,
      json,
      headers: response.headers,
    };
  }
}

function resolveExpectedTier(user: SmokeUserConfig): CheckoutTier | null {
  return user.label === "STARTER" || user.label === "PRO" || user.label === "BUSINESS"
    ? user.label
    : null;
}

function resolveExpectedCreditFloor(tier: string) {
  if (tier !== "FREE" && tier !== "STARTER" && tier !== "PRO" && tier !== "BUSINESS") {
    return null;
  }

  return PLANS[tier as SubscriptionTier].credits;
}

async function loginWithTotp(session: HttpSession, config: LoginConfig, callbackPath: string) {
  const loginResponse = await session.request("/api/auth/login", {
    method: "POST",
    headers: {
      origin: session.origin,
      referer: `${session.origin}/auth/signin`,
    },
    json: {
      email: config.email,
      password: config.password,
      callbackUrl: callbackPath,
    },
  });

  const warning =
    loginResponse.status === 429
      ? String(loginResponse.json?.code || loginResponse.json?.message || "Rate limited while issuing email OTP")
      : undefined;

  if (loginResponse.status !== 200 && loginResponse.status !== 429) {
    throw new Error(`Login failed: ${loginResponse.status} ${loginResponse.text}`);
  }

  const verifyResponse = await session.request("/api/auth/2fa/verify", {
    method: "POST",
    headers: {
      origin: session.origin,
      referer: `${session.origin}/auth/signin`,
    },
    json: {
      email: config.email,
      code: authenticator.generate(config.totpSecret),
      method: "totp",
      callbackUrl: callbackPath,
    },
  });

  if (verifyResponse.status !== 200) {
    throw new Error(`2FA verify failed: ${verifyResponse.status} ${verifyResponse.text}`);
  }

  return {
    loginResponse,
    verifyResponse,
    warning,
  };
}

async function ensureUserSession(
  context: SmokeContext,
  config: SmokeConfig,
  user: SmokeUserConfig,
  callbackPath: string
) {
  const cacheKey = user.email.trim().toLowerCase();
  const cachedSession = context.userSessions.get(cacheKey);
  if (cachedSession) {
    return {
      session: cachedSession,
      reused: true,
      warning: undefined as string | undefined,
    };
  }

  const session = new HttpSession(config.baseUrl, `zakrom-smoke-user/${user.label}`);
  const loginResult = await loginWithTotp(session, user, callbackPath);
  context.userSessions.set(cacheKey, session);

  return {
    session,
    reused: false,
    warning: loginResult.warning,
    loginResponse: loginResult.loginResponse,
    verifyResponse: loginResult.verifyResponse,
  };
}

function buildAdminMutationHeaders(session: HttpSession, refererPath = "/admin/users") {
  const origin = session.origin;
  const csrfToken = session.jar.get("zakrom.admin.csrf");
  invariant(csrfToken, "Missing admin CSRF cookie after /admin load");

  return {
    origin,
    referer: `${origin}${refererPath}`,
    "x-csrf-token": csrfToken,
    "sec-fetch-site": "same-origin",
    accept: "application/json",
    "content-type": "application/json",
  };
}

async function getCreditSummary(session: HttpSession) {
  const response = await session.request("/api/dashboard/credit-summary", {
    headers: {
      accept: "application/json",
    },
  });
  if (response.status !== 200 || !response.json?.ok) {
    throw new Error(`Credit summary failed: ${response.status} ${response.text}`);
  }
  return Number(response.json.data?.currentCredits);
}

async function pollJob(session: HttpSession, jobId: string, timeoutMs: number) {
  const startedAt = Date.now();
  let latest: ResponseSnapshot | null = null;

  while (Date.now() - startedAt <= timeoutMs) {
    latest = await session.request(`/api/jobs/${encodeURIComponent(jobId)}`, {
      headers: { accept: "application/json" },
    });

    if (latest.status !== 200) {
      throw new Error(`Job poll failed: ${latest.status} ${latest.text}`);
    }

    const status = String(latest.json?.status || "");
    if (status === "completed") return latest;
    if (status === "failed" || status === "missing") {
      throw new Error(`Job ${jobId} ended with status=${status}: ${latest.text}`);
    }

    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  throw new Error(`Timed out waiting for job ${jobId}`);
}

async function refreshAdminUsers(context: SmokeContext) {
  invariant(context.adminSession, "Admin session is not initialized");

  const response = await context.adminSession.request("/api/admin/users?limit=100", {
    headers: { accept: "application/json" },
  });
  invariant(response.status === 200, `/api/admin/users returned ${response.status}`);

  context.adminUsersByEmail = normalizeAdminUsers(response.json?.users);
  return {
    response,
    usersByEmail: context.adminUsersByEmail,
  };
}

async function ensureFixtureReadiness(context: SmokeContext, config: SmokeConfig) {
  invariant(context.adminSession, "Admin session is not initialized");

  const repairedUsers: string[] = [];
  const headers = buildAdminMutationHeaders(context.adminSession);

  for (const user of config.billingUsers) {
    const target = context.adminUsersByEmail.get(user.email);
    invariant(target?.id, `Smoke fixture user not found: ${user.email}`);

    if (target.banned) {
      const response = await context.adminSession.request(`/api/admin/users/${target.id}/ban`, {
        method: "DELETE",
        headers,
        json: {
          stepUp: {
            method: "totp",
            value: authenticator.generate(config.admin.totpSecret),
          },
        },
      });
      invariant(response.status === 200, `Fixture unban failed for ${user.email}: ${response.status} ${response.text}`);
      repairedUsers.push(user.email);
    }
  }

  if (repairedUsers.length > 0) {
    await refreshAdminUsers(context);
  }

  const validatedUsers = config.billingUsers.map((user) => {
    const target = context.adminUsersByEmail.get(user.email);
    invariant(target?.id, `Smoke fixture user disappeared: ${user.email}`);
    invariant(target.role === "USER", `${user.email} must stay USER for smoke runs (found ${target.role})`);
    invariant(!target.banned, `${user.email} is still banned after fixture repair`);
    invariant(
      target.twoFactorTotpEnabled === true,
      `${user.email} must keep TOTP enabled for smoke runs`
    );

    const expectedTier = resolveExpectedTier(user);
    if (expectedTier) {
      invariant(
        target.subscriptionTier === expectedTier,
        `${user.email} expected tier=${expectedTier}, found ${target.subscriptionTier}`
      );

      const expectedCreditFloor = resolveExpectedCreditFloor(expectedTier);
      if (expectedCreditFloor !== null) {
        invariant(
          Number(target.credits) >= expectedCreditFloor,
          `${user.email} credits below plan floor (${target.credits} < ${expectedCreditFloor})`
        );
      }
    }

    return {
      email: user.email,
      tier: target.subscriptionTier,
      credits: target.credits,
      repairedBan: repairedUsers.includes(user.email),
    };
  });

  return {
    repairedUsers,
    validatedUsers,
  };
}

async function runSection(name: string, fn: (checks: CheckRecord[]) => Promise<void>) {
  const checks: CheckRecord[] = [];

  try {
    await fn(checks);
    return {
      name,
      ok: checks.every((check) => check.ok || check.skipped),
      checks,
    } satisfies SectionReport;
  } catch (error) {
    checks.push({
      name: `${name} fatal`,
      ok: false,
      details: {
        message: (error as Error).message,
      },
    });

    return {
      name,
      ok: false,
      checks,
    } satisfies SectionReport;
  }
}

async function recordCheck(
  checks: CheckRecord[],
  name: string,
  fn: () => Promise<Omit<CheckRecord, "name" | "ok"> | void>
) {
  const startedAt = Date.now();
  try {
    const result = (await fn()) || {};
    checks.push({
      name,
      ok: true,
      durationMs: Date.now() - startedAt,
      ...result,
    });
  } catch (error) {
    checks.push({
      name,
      ok: false,
      durationMs: Date.now() - startedAt,
      details: {
        message: (error as Error).message,
      },
    });
  }
}

async function runAdminSmoke(config: SmokeConfig, context: SmokeContext) {
  return runSection("admin", async (checks) => {
    const session = new HttpSession(config.baseUrl, "zakrom-smoke-admin/1.0");
    context.adminSession = session;

    await recordCheck(checks, "login + 2fa", async () => {
      const result = await loginWithTotp(session, config.admin, "/admin");
      return {
        status: result.verifyResponse.status,
        details: {
          loginStatus: result.loginResponse.status,
          verifyStatus: result.verifyResponse.status,
        },
        warning: result.warning,
      };
    });

    await recordCheck(checks, "admin page", async () => {
      const response = await session.request("/admin", {
        headers: { accept: "text/html" },
      });
      invariant(response.status === 200, `/admin returned ${response.status}`);
      return { status: response.status };
    });

    await recordCheck(checks, "admin users", async () => {
      const { response, usersByEmail } = await refreshAdminUsers(context);
      return {
        status: response.status,
        details: { count: usersByEmail.size },
      };
    });

    await recordCheck(checks, "admin health", async () => {
      const response = await session.request("/api/admin/health", {
        headers: { accept: "application/json" },
      });
      invariant(response.status === 200, `/api/admin/health returned ${response.status}`);
      invariant(response.json?.database?.status === "healthy", "Database health is not healthy");
      invariant(response.json?.redis?.status === "healthy", "Redis health is not healthy");
      invariant(response.json?.scraper?.status === "healthy", "Scraper health is not healthy");
      return { status: response.status, details: response.json };
    });

    await recordCheck(checks, "fixture readiness", async () => {
      const result = await ensureFixtureReadiness(context, config);
      return {
        details: result,
        warning: result.repairedUsers.length > 0
          ? `Repaired fixture users: ${result.repairedUsers.join(", ")}`
          : undefined,
      };
    });

    await recordCheck(checks, "credit round-trip", async () => {
      const targetEmail = config.adminTargets.creditTargetEmail;
      invariant(targetEmail, "No SMOKE_ADMIN_CREDIT_TARGET_EMAIL configured");
      const target = context.adminUsersByEmail.get(targetEmail);
      invariant(target?.id, `Credit target not found: ${targetEmail}`);

      const headers = buildAdminMutationHeaders(session);
      const plus = await session.request(`/api/admin/users/${target.id}/credits`, {
        method: "POST",
        headers,
        json: {
          amount: 1,
          reason: "Smoke test credit +1",
          stepUp: {
            method: "totp",
            value: authenticator.generate(config.admin.totpSecret),
          },
        },
      });
      invariant(plus.status === 200, `Credit +1 failed: ${plus.status} ${plus.text}`);

      const minus = await session.request(`/api/admin/users/${target.id}/credits`, {
        method: "POST",
        headers,
        json: {
          amount: -1,
          reason: "Smoke test credit revert",
          stepUp: {
            method: "totp",
            value: authenticator.generate(config.admin.totpSecret),
          },
        },
      });
      invariant(minus.status === 200, `Credit -1 failed: ${minus.status} ${minus.text}`);

      return {
        details: {
          targetEmail,
          plus: plus.json,
          minus: minus.json,
        },
      };
    });

    if (config.adminTargets.roleTargetEmail) {
      await recordCheck(checks, "role round-trip", async () => {
        const target = context.adminUsersByEmail.get(config.adminTargets.roleTargetEmail as string);
        invariant(target?.id, `Role target not found: ${config.adminTargets.roleTargetEmail}`);

        const headers = buildAdminMutationHeaders(session);
        const promote = await session.request(`/api/admin/users/${target.id}/role`, {
          method: "PUT",
          headers,
          json: {
            role: "SUPER_ADMIN",
            stepUp: {
              method: "totp",
              value: authenticator.generate(config.admin.totpSecret),
            },
          },
        });
        invariant(promote.status === 200, `Role promote failed: ${promote.status} ${promote.text}`);

        const revert = await session.request(`/api/admin/users/${target.id}/role`, {
          method: "PUT",
          headers,
          json: {
            role: "USER",
            stepUp: {
              method: "totp",
              value: authenticator.generate(config.admin.totpSecret),
            },
          },
        });
        invariant(revert.status === 200, `Role revert failed: ${revert.status} ${revert.text}`);

        return {
          details: {
            targetEmail: config.adminTargets.roleTargetEmail,
            promote: promote.json,
            revert: revert.json,
          },
        };
      });
    } else {
      checks.push({
        name: "role round-trip",
        ok: true,
        skipped: true,
        details: { reason: "SMOKE_ADMIN_ROLE_TARGET_EMAIL not configured" },
      });
    }

    if (config.adminTargets.includeBanRoundTrip && config.adminTargets.banTargetEmail) {
      await recordCheck(checks, "ban round-trip", async () => {
        const target = context.adminUsersByEmail.get(config.adminTargets.banTargetEmail as string);
        invariant(target?.id, `Ban target not found: ${config.adminTargets.banTargetEmail}`);

        const headers = buildAdminMutationHeaders(session);
        const ban = await session.request(`/api/admin/users/${target.id}/ban`, {
          method: "POST",
          headers,
          json: {
            reason: "Smoke test temporary ban",
            stepUp: {
              method: "totp",
              value: authenticator.generate(config.admin.totpSecret),
            },
          },
        });
        invariant(ban.status === 200, `Ban failed: ${ban.status} ${ban.text}`);

        const unban = await session.request(`/api/admin/users/${target.id}/ban`, {
          method: "DELETE",
          headers,
          json: {
            stepUp: {
              method: "totp",
              value: authenticator.generate(config.admin.totpSecret),
            },
          },
        });
        invariant(unban.status === 200, `Unban failed: ${unban.status} ${unban.text}`);

        return {
          details: {
            targetEmail: config.adminTargets.banTargetEmail,
            ban: ban.json,
            unban: unban.json,
          },
        };
      });
    } else {
      checks.push({
        name: "ban round-trip",
        ok: true,
        skipped: true,
        details: { reason: "Ban round-trip is disabled or target email is not configured" },
      });
    }
  });
}

async function runBillingSmoke(config: SmokeConfig, context: SmokeContext) {
  return runSection("billing", async (checks) => {
    for (const user of config.billingUsers) {
      await recordCheck(checks, `${user.label} login + 2fa`, async () => {
        const result = await ensureUserSession(context, config, user, "/dashboard");
        return {
          status: result.verifyResponse?.status,
          details: {
            reused: result.reused,
            loginStatus: result.loginResponse?.status ?? null,
            verifyStatus: result.verifyResponse?.status ?? null,
          },
          warning: result.warning,
        };
      });

      await recordCheck(checks, `${user.label} dashboard`, async () => {
        const { session } = await ensureUserSession(context, config, user, "/dashboard");
        const response = await session.request("/dashboard", {
          headers: { accept: "text/html" },
        });
        invariant(response.status === 200, `/dashboard returned ${response.status}`);
        return { status: response.status };
      });

      await recordCheck(checks, `${user.label} checkout session`, async () => {
        const { session } = await ensureUserSession(context, config, user, "/dashboard");
        const response = await session.request("/api/dashboard/billing/checkout", {
          method: "POST",
          headers: {
            origin: config.baseUrl,
            referer: `${config.baseUrl}/dashboard/settings`,
          },
          json: { tier: user.checkoutTier },
        });
        invariant(response.status === 200, `Checkout failed: ${response.status} ${response.text}`);
        const checkoutUrl = String(response.json?.data?.url || "");
        invariant(checkoutUrl.includes("stripe.com"), `Unexpected checkout URL: ${checkoutUrl}`);
        return { status: response.status, details: { url: checkoutUrl } };
      });

      await recordCheck(checks, `${user.label} topup session`, async () => {
        const { session } = await ensureUserSession(context, config, user, "/dashboard");
        const response = await session.request("/api/dashboard/billing/topup", {
          method: "POST",
          headers: {
            origin: config.baseUrl,
            referer: `${config.baseUrl}/dashboard/settings`,
          },
          json: { packId: "pack_1000" },
        });
        invariant(response.status === 200, `Topup failed: ${response.status} ${response.text}`);
        const topupUrl = String(response.json?.data?.url || "");
        invariant(topupUrl.includes("stripe.com"), `Unexpected topup URL: ${topupUrl}`);
        return { status: response.status, details: { url: topupUrl } };
      });

      await recordCheck(checks, `${user.label} billing portal`, async () => {
        const { session } = await ensureUserSession(context, config, user, "/dashboard");
        const response = await session.request("/api/dashboard/billing/portal", {
          method: "POST",
          headers: {
            origin: config.baseUrl,
            referer: `${config.baseUrl}/dashboard/settings`,
          },
        });
        invariant(response.status === 200, `Portal failed: ${response.status} ${response.text}`);
        const portalUrl = String(response.json?.data?.url || "");
        invariant(portalUrl.includes("stripe.com"), `Unexpected portal URL: ${portalUrl}`);
        return { status: response.status, details: { url: portalUrl } };
      });
    }
  });
}

async function runSearchSmoke(config: SmokeConfig, context: SmokeContext) {
  return runSection("search", async (checks) => {
    if (config.search.mode !== "live") {
      checks.push({
        name: "live search smoke",
        ok: true,
        skipped: true,
        details: { reason: "SMOKE_SEARCH_MODE is not live" },
      });
      return;
    }

    const searchUser = config.billingUsers.find((user) => user.label === config.search.userLabel);
    invariant(searchUser, `Search user not found for label=${config.search.userLabel}`);
    let creditsBefore = Number.NaN;
    let creditsAfter = Number.NaN;

    await recordCheck(checks, "search user session", async () => {
      const result = await ensureUserSession(context, config, searchUser, "/dashboard");
      return {
        status: result.verifyResponse?.status,
        details: {
          reused: result.reused,
          loginStatus: result.loginResponse?.status ?? null,
          verifyStatus: result.verifyResponse?.status ?? null,
        },
        warning: result.warning,
      };
    });

    await recordCheck(checks, "search credits before", async () => {
      const { session } = await ensureUserSession(context, config, searchUser, "/dashboard");
      creditsBefore = await getCreditSummary(session);
      return { details: { currentCredits: creditsBefore } };
    });

    await recordCheck(checks, "dashboard search request", async () => {
      const { session } = await ensureUserSession(context, config, searchUser, "/dashboard");
      const response = await session.request("/api/dashboard/search", {
        method: "POST",
        headers: {
          origin: config.baseUrl,
          referer: `${config.baseUrl}/dashboard`,
        },
        json: {
          city: config.search.city,
          keyword: config.search.keyword,
          deepSearch: config.search.deepSearch,
        },
      });
      invariant(response.status === 200, `Search failed: ${response.status} ${response.text}`);
      invariant(response.json?.ok === true, `Search response not ok: ${response.text}`);

      let outcome: Record<string, unknown> = {
        mode: response.json?.mode || "unknown",
      };

      if (response.json?.mode === "job") {
        const jobId = String(response.json?.jobId || "");
        invariant(jobId, "Search job response is missing jobId");
        const jobResponse = await pollJob(session, jobId, config.search.timeoutMs);
        outcome = {
          ...outcome,
          jobId,
          finalStatus: jobResponse.json?.status,
        };
      } else {
        invariant(Array.isArray(response.json?.data), "Search data response is invalid");
        outcome = {
          ...outcome,
          resultCount: response.json.data.length,
          historyId: response.json?.historyId || null,
          reportId: response.json?.reportId || null,
          chargedCredits: response.json?.chargedCredits ?? null,
        };

        const historyId = String(response.json?.historyId || "");
        if (historyId) {
          const historyResponse = await session.request(
            `/api/dashboard/search-history/${encodeURIComponent(historyId)}/results`,
            { headers: { accept: "application/json" } }
          );
          invariant(historyResponse.status === 200, `History results failed: ${historyResponse.status}`);
          invariant(historyResponse.json?.ok === true, "History results payload is invalid");
          outcome.historyResultCount = Array.isArray(historyResponse.json?.data?.results)
            ? historyResponse.json.data.results.length
            : null;
        }
      }

      return {
        status: response.status,
        details: outcome,
      };
    });

    await recordCheck(checks, "search history listing", async () => {
      const { session } = await ensureUserSession(context, config, searchUser, "/dashboard");
      const response = await session.request("/api/dashboard/search-history?limit=5", {
        headers: { accept: "application/json" },
      });
      invariant(response.status === 200, `Search history failed: ${response.status} ${response.text}`);
      invariant(response.json?.ok === true, "Search history payload is invalid");
      const items = Array.isArray(response.json?.data) ? response.json.data : [];
      return {
        status: response.status,
        details: { count: items.length },
      };
    });

    await recordCheck(checks, "search credits after", async () => {
      const { session } = await ensureUserSession(context, config, searchUser, "/dashboard");
      creditsAfter = await getCreditSummary(session);
      if (config.search.expectCreditDecrease) {
        invariant(
          Number.isFinite(creditsBefore) && Number.isFinite(creditsAfter) && creditsAfter < creditsBefore,
          `Expected credits to decrease. before=${creditsBefore} after=${creditsAfter}`
        );
      }
      return {
        details: {
          currentCredits: creditsAfter,
          delta: Number.isFinite(creditsBefore) && Number.isFinite(creditsAfter) ? creditsAfter - creditsBefore : null,
        },
      };
    });
  });
}

function ensureReportDir(filePath: string) {
  mkdirSync(path.dirname(filePath), { recursive: true });
}

async function main() {
  const config = resolveConfig();
  ensureReportDir(config.reportPath);
  const context: SmokeContext = {
    adminSession: null,
    adminUsersByEmail: new Map(),
    userSessions: new Map(),
  };

  const report: SmokeReport = {
    startedAt: new Date().toISOString(),
    baseUrl: config.baseUrl,
    searchMode: config.search.mode,
    billingUsers: config.billingUsers.map((user) => user.label),
    sections: [],
  };

  report.sections.push(await runAdminSmoke(config, context));
  report.sections.push(await runBillingSmoke(config, context));
  report.sections.push(await runSearchSmoke(config, context));
  report.finishedAt = new Date().toISOString();

  writeFileSync(config.reportPath, JSON.stringify(report, null, 2), "utf8");

  const failedChecks = report.sections.flatMap((section) => section.checks.filter((check) => !check.ok && !check.skipped));
  const skippedChecks = report.sections.flatMap((section) => section.checks.filter((check) => check.skipped));

  console.log(JSON.stringify(report, null, 2));
  console.log(`\nSmoke report saved to ${config.reportPath}`);
  console.log(`Failed checks: ${failedChecks.length}`);
  console.log(`Skipped checks: ${skippedChecks.length}`);

  if (failedChecks.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
