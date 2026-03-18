type EnvShape = Record<string, string | undefined>;

type ProxyCheckResponse = {
  status?: string;
  ip?: string;
  [key: string]: unknown;
};

type ProxyCheckEntry = {
  proxy?: string;
  type?: string;
  risk?: string | number;
  provider?: string;
  organisation?: string;
  [key: string]: unknown;
};

export type ProxyCheckVerdict = {
  proxy: boolean;
  type: string | null;
  risk: number | null;
  provider: string | null;
  source: "proxycheck";
};

export type AntiBotDecision =
  | {
      action: "allow";
      reason:
        | "disabled"
        | "path-excluded"
        | "allowlisted"
        | "missing-ip"
        | "private-ip"
        | "clean"
        | "provider-unavailable";
      ip: string | null;
      verdict?: ProxyCheckVerdict | null;
    }
  | {
      action: "block";
      reason: "anonymous-network";
      ip: string;
      verdict: ProxyCheckVerdict;
    };

type AntiBotConfig = {
  enabled: boolean;
  allowlistIps: string[];
  excludedPrefixes: string[];
  protectedApiPrefixes: string[];
  cacheTtlSec: number;
  providerTimeoutMs: number;
  proxyCheckKey: string | null;
  trustCdnHeaders: boolean;
  trustForwardedHeaders: boolean;
};

type RequestLike = {
  headers: Headers;
  nextUrl?: { pathname?: string };
};

type CacheEntry = {
  expiresAt: number;
  verdict: ProxyCheckVerdict | null;
  unavailable?: boolean;
};

const DEFAULT_EXCLUDED_PREFIXES = [
  "/api/webhooks",
  "/api/security/csp-report",
  "/api/v1",
  "/api/jobs",
  "/api/exports",
  "/api/visual-exports",
];

const DEFAULT_PROTECTED_API_PREFIXES = [
  "/api/auth",
  "/api/account",
  "/api/dashboard",
  "/api/admin",
];

const inspectionCache = new Map<string, CacheEntry>();

function parseBoolean(value: string | undefined, defaultValue: boolean) {
  if (value == null) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return defaultValue;
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return defaultValue;
}

function parseNumber(value: string | undefined, defaultValue: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

function parseList(value: string | undefined) {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function getConfig(env: EnvShape = process.env): AntiBotConfig {
  return {
    enabled: parseBoolean(env.SECURITY_ANTIBOT_ENABLED, false),
    allowlistIps: parseList(env.SECURITY_ANTIBOT_ALLOWLIST_IPS).map((ip) => normalizeIp(ip) ?? ip),
    excludedPrefixes: [
      ...DEFAULT_EXCLUDED_PREFIXES,
      ...parseList(env.SECURITY_ANTIBOT_EXCLUDED_PATH_PREFIXES),
    ],
    protectedApiPrefixes: [
      ...DEFAULT_PROTECTED_API_PREFIXES,
      ...parseList(env.SECURITY_ANTIBOT_PROTECTED_API_PREFIXES),
    ],
    cacheTtlSec: parseNumber(env.SECURITY_ANTIBOT_CACHE_TTL_SEC, 21_600),
    providerTimeoutMs: parseNumber(env.SECURITY_ANTIBOT_TIMEOUT_MS, 1_200),
    proxyCheckKey: env.SECURITY_ANTIBOT_PROXYCHECK_KEY?.trim() || null,
    trustCdnHeaders: parseBoolean(env.SECURITY_ANTIBOT_TRUST_CDN_HEADERS, false),
    trustForwardedHeaders: parseBoolean(env.SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR, false),
  };
}

export function normalizeIp(input: string | null | undefined) {
  if (!input) return null;

  let ip = input.split(",")[0]?.trim();
  if (!ip) return null;

  if (ip.startsWith("[")) {
    const closingBracketIndex = ip.indexOf("]");
    if (closingBracketIndex >= 0) {
      ip = ip.slice(1, closingBracketIndex);
    }
  }

  if (ip.startsWith("::ffff:")) {
    ip = ip.slice("::ffff:".length);
  }

  const zoneDelimiter = ip.indexOf("%");
  if (zoneDelimiter >= 0) {
    ip = ip.slice(0, zoneDelimiter);
  }

  if (ip === "::1") return "127.0.0.1";
  return ip || null;
}

function isPrivateIpv4(ip: string) {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [a, b] = parts;

  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 0) return true;

  return false;
}

function isPrivateIpv6(ip: string) {
  const normalized = ip.toLowerCase();
  return (
    normalized === "::1" ||
    normalized === "::" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized.startsWith("2001:db8")
  );
}

export function isPrivateOrLoopbackIp(ip: string) {
  if (ip.includes(".")) return isPrivateIpv4(ip);
  if (ip.includes(":")) return isPrivateIpv6(ip);
  return false;
}

export function getClientIpFromHeaders(headers: Headers, env: EnvShape = process.env) {
  const config = getConfig(env);
  const realIp = normalizeIp(headers.get("x-real-ip"));
  if (realIp) return realIp;

  if (config.trustCdnHeaders) {
    const cdnIp =
      normalizeIp(headers.get("cf-connecting-ip")) ||
      normalizeIp(headers.get("true-client-ip"));
    if (cdnIp) return cdnIp;
  }

  if (config.trustForwardedHeaders) {
    return (
      normalizeIp(headers.get("x-forwarded-for")) ||
      normalizeIp(headers.get("forwarded")?.match(/for=\"?([^;\"]+)/i)?.[1]) ||
      null
    );
  }

  return null;
}

function pathHasPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function shouldInspectPath(pathname: string, env: EnvShape = process.env) {
  const config = getConfig(env);

  if (!config.enabled) return false;
  if (config.excludedPrefixes.some((prefix) => pathHasPrefix(pathname, prefix))) return false;

  if (pathname.startsWith("/api/")) {
    return config.protectedApiPrefixes.some((prefix) => pathHasPrefix(pathname, prefix));
  }

  return true;
}

function buildProxyCheckUrl(ip: string, config: AntiBotConfig) {
  const url = new URL(`https://proxycheck.io/v2/${encodeURIComponent(ip)}`);
  url.searchParams.set("vpn", "1");
  url.searchParams.set("risk", "1");
  url.searchParams.set("asn", "1");

  if (config.proxyCheckKey) {
    url.searchParams.set("key", config.proxyCheckKey);
  }

  return url.toString();
}

function parseProxyCheckVerdict(payload: ProxyCheckResponse, ip: string): ProxyCheckVerdict | null {
  const responseKey = typeof payload.ip === "string" ? payload.ip : ip;
  const entry = (payload[ip] ?? payload[responseKey]) as ProxyCheckEntry | undefined;

  if (!entry || typeof entry !== "object") return null;

  const proxy = String(entry.proxy ?? "").toLowerCase() === "yes";
  const type = typeof entry.type === "string" && entry.type.trim() ? entry.type.trim() : null;
  const riskValue = Number(entry.risk);
  const risk = Number.isFinite(riskValue) ? riskValue : null;
  const provider =
    typeof entry.provider === "string" && entry.provider.trim()
      ? entry.provider.trim()
      : typeof entry.organisation === "string" && entry.organisation.trim()
        ? entry.organisation.trim()
        : null;

  return {
    proxy,
    type,
    risk,
    provider,
    source: "proxycheck",
  };
}

async function queryProxyCheck(
  ip: string,
  config: AntiBotConfig,
  fetchImpl: typeof fetch,
  now: number
) {
  const cached = inspectionCache.get(ip);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.providerTimeoutMs);

  try {
    const response = await fetchImpl(buildProxyCheckUrl(ip, config), {
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      const failedEntry: CacheEntry = {
        expiresAt: now + 60_000,
        verdict: null,
        unavailable: true,
      };
      inspectionCache.set(ip, failedEntry);
      return failedEntry;
    }

    const payload = (await response.json()) as ProxyCheckResponse;
    const status = String(payload.status ?? "").toLowerCase();
    if (!["ok", "warning"].includes(status)) {
      const unavailableEntry: CacheEntry = {
        expiresAt: now + 60_000,
        verdict: null,
        unavailable: true,
      };
      inspectionCache.set(ip, unavailableEntry);
      return unavailableEntry;
    }

    const verdict = parseProxyCheckVerdict(payload, ip);
    const cacheEntry: CacheEntry = {
      expiresAt: now + config.cacheTtlSec * 1000,
      verdict,
    };
    inspectionCache.set(ip, cacheEntry);
    return cacheEntry;
  } catch {
    const unavailableEntry: CacheEntry = {
      expiresAt: now + 60_000,
      verdict: null,
      unavailable: true,
    };
    inspectionCache.set(ip, unavailableEntry);
    return unavailableEntry;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function inspectRequestForAntiBot(
  request: RequestLike,
  options?: {
    env?: EnvShape;
    fetchImpl?: typeof fetch;
    now?: number;
  }
): Promise<AntiBotDecision> {
  const env = options?.env ?? process.env;
  const config = getConfig(env);
  const pathname = request.nextUrl?.pathname ?? "/";

  if (!config.enabled) {
    return { action: "allow", reason: "disabled", ip: null };
  }

  if (!shouldInspectPath(pathname, env)) {
    return { action: "allow", reason: "path-excluded", ip: null };
  }

  const ip = getClientIpFromHeaders(request.headers, env);
  if (!ip) {
    return { action: "allow", reason: "missing-ip", ip: null };
  }

  if (config.allowlistIps.includes(ip)) {
    return { action: "allow", reason: "allowlisted", ip };
  }

  if (isPrivateOrLoopbackIp(ip)) {
    return { action: "allow", reason: "private-ip", ip };
  }

  const cacheEntry = await queryProxyCheck(ip, config, options?.fetchImpl ?? fetch, options?.now ?? Date.now());
  if (cacheEntry.unavailable) {
    return { action: "allow", reason: "provider-unavailable", ip };
  }

  if (!cacheEntry.verdict) {
    return { action: "allow", reason: "clean", ip };
  }

  if (cacheEntry.verdict.proxy) {
    return {
      action: "block",
      reason: "anonymous-network",
      ip,
      verdict: cacheEntry.verdict,
    };
  }

  return { action: "allow", reason: "clean", ip, verdict: cacheEntry.verdict };
}

export function describeBlockedNetwork(verdict: ProxyCheckVerdict) {
  const type = verdict.type?.toLowerCase() ?? "";

  if (type.includes("tor")) return "Tor";
  if (type.includes("vpn")) return "VPN veya veri merkezi";
  if (type.includes("residential")) return "residential proxy";
  if (type.includes("compromised")) return "ele gecirilmis sunucu";
  if (type.includes("proxy")) return "anonim proxy";
  return "anonim ag";
}

export function clearAntiBotCacheForTests() {
  inspectionCache.clear();
}
