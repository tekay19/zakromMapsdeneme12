import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { decode } from "next-auth/jwt";

function isCspNonceEnabled() {
  return process.env.SECURITY_CSP_NONCE_ENABLED === "true";
}

function isCspReportOnly() {
  return process.env.SECURITY_CSP_REPORT_ONLY !== "false";
}

function createRequestId() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) {
    return cryptoApi.randomUUID();
  }
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const value of bytes) {
    binary += String.fromCharCode(value);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function createNonce() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return encodeBase64Url(bytes);
}

function buildCspHeader(nonce: string) {
  const isDev = process.env.NODE_ENV !== "production";
  const scriptSrc = [
    "script-src",
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    "https://maps.googleapis.com",
    "https://js.stripe.com",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  const connectSrc = [
    "connect-src",
    "'self'",
    "https://maps.googleapis.com",
    "https://maps.gstatic.com",
    "https://api.stripe.com",
    ...(isDev ? ["ws:", "wss:"] : []),
  ].join(" ");

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    connectSrc,
    "frame-src 'self' https://js.stripe.com",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "report-uri /api/security/csp-report",
  ].join("; ");
}

function applySecurityHeaders(response: NextResponse, requestId: string, nonce: string | null) {
  response.headers.set("x-request-id", requestId);

  // ── Core HTTP Security Headers ──
  response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("X-DNS-Prefetch-Control", "off");
  response.headers.set("X-Download-Options", "noopen");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");

  if (!nonce) return;

  response.headers.set("x-nonce", nonce);
  const cspValue = buildCspHeader(nonce);
  if (isCspReportOnly()) {
    response.headers.set("Content-Security-Policy-Report-Only", cspValue);
  } else {
    response.headers.set("Content-Security-Policy", cspValue);
  }
}

// ── Admin Rate Limiting (in-memory, lightweight for edge) ──
const adminRateLimitStore = new Map<string, { count: number; resetAt: number }>();
const ADMIN_PAGE_LIMIT = 60;
const ADMIN_API_LIMIT = 30;
const ADMIN_WINDOW_MS = 60_000;

function checkAdminRateLimit(ip: string, isApi: boolean): { allowed: boolean; retryAfter: number } {
  const limit = isApi ? ADMIN_API_LIMIT : ADMIN_PAGE_LIMIT;
  const key = `admin:${isApi ? "api" : "page"}:${ip}`;
  const now = Date.now();
  const current = adminRateLimitStore.get(key);

  if (!current || now > current.resetAt) {
    adminRateLimitStore.set(key, { count: 1, resetAt: now + ADMIN_WINDOW_MS });
    return { allowed: true, retryAfter: Math.ceil(ADMIN_WINDOW_MS / 1000) };
  }

  current.count += 1;
  const allowed = current.count <= limit;
  const retryAfter = Math.max(0, Math.ceil((current.resetAt - now) / 1000));
  return { allowed, retryAfter };
}

function isLoggedIn(request: NextRequest) {
  return Boolean(
    request.cookies.get("__Secure-authjs.session-token")?.value ||
    request.cookies.get("authjs.session-token")?.value
  );
}

function getAdminWhitelistedIps(): string[] {
  const raw = process.env.ADMIN_WHITELIST_IPS || "";
  return raw
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "127.0.0.1"
  );
}

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const protectedPath = /^\/(dashboard|search|analytics)(\/|$)/.test(pathname);
  const adminPath = /^\/admin(\/|$)/.test(pathname);
  const adminApiPath = /^\/api\/admin(\/|$)/.test(pathname);
  const requestId = request.headers.get("x-request-id") || createRequestId();
  const cspNonce = isCspNonceEnabled() ? createNonce() : null;

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("x-pathname", pathname);
  if (cspNonce) {
    requestHeaders.set("x-nonce", cspNonce);
    requestHeaders.set("x-csp-nonce", cspNonce);
  }

  // Admin pages & API require login AND appropriate role AND IP check
  if (adminPath || adminApiPath) {
    // 1. Check IP Whitelist
    const whitelistedIps = getAdminWhitelistedIps();
    const clientIp = getClientIp(request);
    if (whitelistedIps.length > 0) {
      if (!whitelistedIps.includes(clientIp)) {
        console.warn(`[Security] Blocked unauthorized admin access attempt from IP: ${clientIp}`);
        return new NextResponse("403 Forbidden - Bu IP adresi admin paneline erişemez.", { status: 403 });
      }
    }

    // 2. Rate limit admin requests
    const rl = checkAdminRateLimit(clientIp, adminApiPath);
    if (!rl.allowed) {
      return new NextResponse("429 Too Many Requests", {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfter) },
      });
    }

    // 3. Body size check for POST/PUT/PATCH (max 1MB)
    if (adminApiPath && ["POST", "PUT", "PATCH"].includes(request.method)) {
      const contentLength = Number(request.headers.get("content-length") || "0");
      if (contentLength > 1_048_576) {
        return new NextResponse("413 Payload Too Large", { status: 413 });
      }
    }

    const tokenValue = request.cookies.get("__Secure-authjs.session-token")?.value || request.cookies.get("authjs.session-token")?.value;

    if (!tokenValue) {
      const response = NextResponse.redirect(new URL("/auth/signin", request.url));
      applySecurityHeaders(response, requestId, cspNonce);
      return response;
    }

    try {
      const salt = request.cookies.has("__Secure-authjs.session-token") ? "__Secure-authjs.session-token" : "authjs.session-token";
      const decoded = await decode({
        token: tokenValue,
        secret: process.env.AUTH_SECRET || "",
        salt: salt
      });

      if (!decoded || decoded.role !== "SUPER_ADMIN" || decoded.banned) {
        // If USER or BANNED, redirect them away from admin pages
        const redirectUrl = new URL("/dashboard", request.url);
        const response = NextResponse.redirect(redirectUrl);
        applySecurityHeaders(response, requestId, cspNonce);
        return response;
      }
    } catch (e) {
      console.error("JWT decode failed in middleware:", e);
      // Fallback to signin if token is mangled
      const response = NextResponse.redirect(new URL("/auth/signin", request.url));
      applySecurityHeaders(response, requestId, cspNonce);
      return response;
    }
  }

  // Check normal protection
  if (protectedPath && !adminPath && !adminApiPath) {
    if (!isLoggedIn(request)) {
      const response = NextResponse.redirect(new URL("/auth/signin", request.url));
      applySecurityHeaders(response, requestId, cspNonce);
      return response;
    }
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  applySecurityHeaders(response, requestId, cspNonce);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};

