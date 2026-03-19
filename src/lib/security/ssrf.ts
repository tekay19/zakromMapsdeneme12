import dns from "node:dns/promises";
import net from "node:net";

const BLOCKED_EXACT_HOSTS = new Set([
  "localhost",
  "metadata.google.internal",
  "100.100.100.200",
  "169.254.169.254",
  "169.254.170.2",
]);

const BLOCKED_HOST_SUFFIXES = [".local", ".internal"];

function isMockLoopbackBypassEnabled() {
  const raw = String(process.env.GOOGLE_PLACES_MOCK || "").trim().toLowerCase();
  return raw === "1" || raw === "true";
}

function isLoopbackHost(host: string) {
  const lower = host.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1" || lower === "::1";
}

function isLocalHostname(host: string) {
  const lower = host.toLowerCase();
  if (BLOCKED_EXACT_HOSTS.has(lower)) return true;
  return BLOCKED_HOST_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

function ipToLong(ip: string) {
  const parts = ip.split(".").map((segment) => Number(segment));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function inRange(ip: string, from: string, to: string) {
  const long = ipToLong(ip);
  const start = ipToLong(from);
  const end = ipToLong(to);
  if (long === null || start === null || end === null) return false;
  return long >= start && long <= end;
}

export function isPrivateOrLocalIp(ip: string) {
  if (net.isIP(ip) === 6) {
    const lower = ip.toLowerCase();
    return (
      lower === "::1" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80:")
    );
  }

  if (net.isIP(ip) !== 4) return true;
  return (
    ip === "127.0.0.1" ||
    inRange(ip, "10.0.0.0", "10.255.255.255") ||
    inRange(ip, "172.16.0.0", "172.31.255.255") ||
    inRange(ip, "192.168.0.0", "192.168.255.255") ||
    inRange(ip, "169.254.0.0", "169.254.255.255") ||
    ip === "0.0.0.0" ||
    BLOCKED_EXACT_HOSTS.has(ip)
  );
}

export class SsrfBlockedError extends Error {
  code = "SSRF_BLOCKED" as const;
}

function buildBlocked(reason: string) {
  return new SsrfBlockedError(`SSRF blocked: ${reason}`);
}

export async function assertScrapeUrlSafe(urlValue: string) {
  const parsed = new URL(urlValue);
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") {
    throw buildBlocked(`unsupported protocol (${protocol})`);
  }
  if (parsed.username || parsed.password) {
    throw buildBlocked("credentials-in-url is not allowed");
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw buildBlocked("missing hostname");
  }
  if (isMockLoopbackBypassEnabled() && isLoopbackHost(host)) {
    return;
  }
  if (isLocalHostname(host)) {
    throw buildBlocked(`blocked hostname (${host})`);
  }

  if (net.isIP(host)) {
    if (isPrivateOrLocalIp(host)) {
      throw buildBlocked(`blocked ip (${host})`);
    }
    return;
  }

  let resolved: Array<{ address: string }> = [];
  try {
    const raw = await dns.lookup(host, { all: true, verbatim: true });
    resolved = Array.isArray(raw) ? raw : [raw];
  } catch {
    // DNS may be transiently unavailable or host can be NXDOMAIN.
    // Let upstream network stack classify DNS failures as DNS_ERROR instead of SSRF_BLOCKED.
    return;
  }

  for (const record of resolved) {
    if (isPrivateOrLocalIp(record.address)) {
      throw buildBlocked(`blocked resolved ip (${record.address})`);
    }
  }
}

export async function resolveSafeScrapeUrl(rawUrl: string, options?: { maxRedirects?: number; timeoutMs?: number }) {
  const maxRedirects = Math.max(0, Math.min(5, Number(options?.maxRedirects ?? 3)));
  const timeoutMs = Math.max(1000, Number(options?.timeoutMs ?? 8000));

  let current = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    await assertScrapeUrlSafe(current);

    if (i === maxRedirects) break;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
      });

      const status = Number(response.status || 0);
      const isRedirect = status >= 300 && status < 400;
      if (!isRedirect) break;

      const location = response.headers.get("location");
      if (!location) break;
      current = new URL(location, current).toString();
    } finally {
      clearTimeout(timeout);
    }
  }

  await assertScrapeUrlSafe(current);
  return current;
}

export function isSsrfBlockedError(error: unknown) {
  return Boolean(error && typeof error === "object" && (error as any).code === "SSRF_BLOCKED");
}
