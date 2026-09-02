import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { decode, type JWT } from "next-auth/jwt";

import { canAccessSuperAdminPanel } from "@/lib/admin/access";
import {
  ADMIN_CSRF_COOKIE_NAME,
  ADMIN_CSRF_HEADER_NAME,
  isAdminMutationMethod,
  validateAdminCsrfToken,
  validateStrictAdminOrigin,
} from "@/lib/admin/mutation-security";
import { IMPERSONATION_COOKIE_ALIASES } from "@/lib/auth/impersonation";
import {
  describeBlockedNetwork,
  getClientIpFromHeaders,
  inspectRequestForAntiBot,
} from "@/lib/security/anti-bot";

function isCspNonceEnabled() {
  return process.env.SECURITY_CSP_NONCE_ENABLED === "true";
}

function isCspReportOnly() {
  return process.env.SECURITY_CSP_REPORT_ONLY === "true";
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

function createAdminCsrfToken() {
  const bytes = new Uint8Array(32);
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

function applySecurityHeaders(response: NextResponse, requestId: string, nonce: string | null, isHttpsRequest: boolean) {
  const enableHsts = process.env.SECURITY_ENABLE_HSTS === "true";
  response.headers.set("x-request-id", requestId);
  if (enableHsts && isHttpsRequest) {
    response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  } else {
    response.headers.delete("Strict-Transport-Security");
  }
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

function clearImpersonationCookies(response: NextResponse) {
  for (const alias of IMPERSONATION_COOKIE_ALIASES) {
    response.cookies.delete(alias);
  }
}

function createNotFoundResponse(requestId: string, nonce: string | null, isApiRequest: boolean, isHttpsRequest: boolean) {
  const response = new NextResponse(
    isApiRequest
      ? JSON.stringify({
          error: "Not Found",
          code: "NOT_FOUND",
        })
      : "404 Not Found",
    {
      status: 404,
      headers: isApiRequest
        ? {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
          }
        : {
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-store",
          },
    }
  );
  applySecurityHeaders(response, requestId, nonce, isHttpsRequest);
  return response;
}

function createAdminApiErrorResponse(
  requestId: string,
  nonce: string | null,
  isHttpsRequest: boolean,
  status: number,
  code: string,
  message: string
) {
  const response = NextResponse.json(
    {
      ok: false,
      code,
      message,
      error: message,
    },
    {
      status,
      headers: {
        "cache-control": "no-store",
      },
    }
  );
  applySecurityHeaders(response, requestId, nonce, isHttpsRequest);
  return response;
}

function createUserApiErrorResponse(
  requestId: string,
  nonce: string | null,
  isHttpsRequest: boolean,
  status: number,
  code: string,
  message: string
) {
  const response = NextResponse.json(
    {
      ok: false,
      code,
      message,
      error: message,
    },
    {
      status,
      headers: {
        "cache-control": "no-store",
      },
    }
  );
  applySecurityHeaders(response, requestId, nonce, isHttpsRequest);
  return response;
}

function createRedirectResponse(
  request: NextRequest,
  requestId: string,
  nonce: string | null,
  isHttpsRequest: boolean,
  pathname: string
) {
  const response = NextResponse.redirect(new URL(pathname, request.url));
  applySecurityHeaders(response, requestId, nonce, isHttpsRequest);
  return response;
}

type SessionTokenPayload = JWT & {
  id?: string;
  role?: string;
  banned?: boolean;
};

function matchesPanelAlias(pathname: string) {
  return [
    /^\/admin-users(\/|$)/,
    /^\/admin-panel(\/|$)/,
    /^\/user-panel(\/|$)/,
    /^\/user-dashboard(\/|$)/,
  ].some((pattern) => pattern.test(pathname));
}

function resolveSessionCookie(request: NextRequest) {
  const secureCookie = request.cookies.get("__Secure-authjs.session-token")?.value;
  if (secureCookie) {
    return {
      tokenValue: secureCookie,
      salt: "__Secure-authjs.session-token",
    } as const;
  }

  const regularCookie = request.cookies.get("authjs.session-token")?.value;
  if (regularCookie) {
    return {
      tokenValue: regularCookie,
      salt: "authjs.session-token",
    } as const;
  }

  return null;
}

async function decodeSessionToken(request: NextRequest): Promise<SessionTokenPayload | null> {
  const sessionCookie = resolveSessionCookie(request);
  if (!sessionCookie) return null;

  return (await decode({
    token: sessionCookie.tokenValue,
    secret: process.env.AUTH_SECRET || "",
    salt: sessionCookie.salt,
  })) as SessionTokenPayload | null;
}

function getAdminWhitelistedIps(): string[] {
  const raw = process.env.ADMIN_WHITELIST_IPS || "";
  return raw
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const protectedPath = /^\/(dashboard|search|analytics)(\/|$)/.test(pathname);
  const protectedUserApiPath = /^\/api\/(dashboard|jobs|exports|visual-exports)(\/|$)/.test(pathname);
  const adminPath = /^\/admin(\/|$)/.test(pathname);
  const adminApiPath = /^\/api\/admin(\/|$)/.test(pathname);
  const concealedPanelPath = matchesPanelAlias(pathname);
  const requestId = request.headers.get("x-request-id") || createRequestId();
  const cspNonce = isCspNonceEnabled() ? createNonce() : null;
  const isHttpsRequest = request.headers.get("x-forwarded-proto") === "https";
  let shouldSeedAdminCsrf = false;
  let shouldClearImpersonation = pathname === "/api/auth/signout" || pathname === "/auth/signout";

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("x-pathname", pathname);
  if (cspNonce) {
    requestHeaders.set("x-nonce", cspNonce);
    requestHeaders.set("x-csp-nonce", cspNonce);
  }

  const antiBotDecision = await inspectRequestForAntiBot(request);
  if (antiBotDecision.action === "block") {
    const networkLabel = describeBlockedNetwork(antiBotDecision.verdict);
    console.warn(
      `[Security] Anti-bot blocked ${antiBotDecision.ip} on ${pathname} (${networkLabel}, risk=${
        antiBotDecision.verdict.risk ?? "n/a"
      })`
    );

    const isApiRequest = pathname.startsWith("/api/");
    const response = new NextResponse(
      isApiRequest
        ? JSON.stringify({
            error: "Proxy veya VPN uzerinden erisim engellendi.",
            code: "PROXY_BLOCKED",
          })
        : `403 Forbidden - ${networkLabel} uzerinden erisim engellendi.`,
      {
        status: 403,
        headers: isApiRequest
          ? {
              "content-type": "application/json; charset=utf-8",
              "cache-control": "no-store",
              "x-antibot-status": "blocked",
            }
          : {
              "content-type": "text/plain; charset=utf-8",
              "cache-control": "no-store",
              "x-antibot-status": "blocked",
            },
      }
    );
    applySecurityHeaders(response, requestId, cspNonce, isHttpsRequest);
    return response;
  }

  requestHeaders.set("x-antibot-status", antiBotDecision.reason);

  if (concealedPanelPath) {
    return createNotFoundResponse(requestId, cspNonce, pathname.startsWith("/api/"), isHttpsRequest);
  }

  if (adminPath || adminApiPath) {
    const whitelistedIps = getAdminWhitelistedIps();
    const clientIp = getClientIpFromHeaders(request.headers) || "127.0.0.1";
    if (whitelistedIps.length > 0 && !whitelistedIps.includes(clientIp)) {
      return createNotFoundResponse(requestId, cspNonce, adminApiPath, isHttpsRequest);
    }

    try {
      const decoded = await decodeSessionToken(request);

      if (!decoded || !canAccessSuperAdminPanel(decoded.role) || decoded.banned || !decoded.id) {
        shouldClearImpersonation = shouldClearImpersonation || Boolean(
          request.cookies.get(IMPERSONATION_COOKIE_ALIASES[0])?.value ||
          request.cookies.get(IMPERSONATION_COOKIE_ALIASES[1])?.value
        );
        const response = createNotFoundResponse(requestId, cspNonce, adminApiPath, isHttpsRequest);
        if (shouldClearImpersonation) {
          clearImpersonationCookies(response);
        }
        return response;
      }

      shouldSeedAdminCsrf = true;
    } catch (error) {
      console.error("JWT decode failed in proxy:", error);
      return createNotFoundResponse(requestId, cspNonce, adminApiPath, isHttpsRequest);
    }

    if (adminApiPath && isAdminMutationMethod(request.method)) {
      const contentLength = Number(request.headers.get("content-length") || "0");
      if (contentLength > 1_048_576) {
        return createAdminApiErrorResponse(
          requestId,
          cspNonce,
          isHttpsRequest,
          413,
          "PAYLOAD_TOO_LARGE",
          "Istek govdesi cok buyuk."
        );
      }

      const originResult = validateStrictAdminOrigin({
        requestUrl: request.url,
        originHeader: request.headers.get("origin"),
        secFetchSiteHeader: request.headers.get("sec-fetch-site"),
        hostHeader: request.headers.get("host"),
        xForwardedHostHeader: request.headers.get("x-forwarded-host"),
        xForwardedProtoHeader: request.headers.get("x-forwarded-proto"),
        forwardedHeader: request.headers.get("forwarded"),
      });

      if (!originResult.ok) {
        return createAdminApiErrorResponse(
          requestId,
          cspNonce,
          isHttpsRequest,
          403,
          originResult.code,
          originResult.message
        );
      }

      const csrfResult = validateAdminCsrfToken({
        cookieToken: request.cookies.get(ADMIN_CSRF_COOKIE_NAME)?.value,
        headerToken: request.headers.get(ADMIN_CSRF_HEADER_NAME),
      });

      if (!csrfResult.ok) {
        return createAdminApiErrorResponse(
          requestId,
          cspNonce,
          isHttpsRequest,
          403,
          csrfResult.code,
          csrfResult.message
        );
      }
    }
  }

  if (protectedPath || protectedUserApiPath) {
    try {
      const decoded = await decodeSessionToken(request);
      if (!decoded || !decoded.id) {
        shouldClearImpersonation = shouldClearImpersonation || Boolean(
          request.cookies.get(IMPERSONATION_COOKIE_ALIASES[0])?.value ||
          request.cookies.get(IMPERSONATION_COOKIE_ALIASES[1])?.value
        );
        const response = protectedUserApiPath
          ? createUserApiErrorResponse(
              requestId,
              cspNonce,
              isHttpsRequest,
              401,
              "SESSION_EXPIRED",
              "Oturum suresi doldu. Lutfen yeniden giris yapin."
            )
          : createRedirectResponse(
              request,
              requestId,
              cspNonce,
              isHttpsRequest,
              `/auth/signin?reason=session_expired&callbackUrl=${encodeURIComponent(
                `${request.nextUrl.pathname}${request.nextUrl.search}`
              )}`
            );
        if (shouldClearImpersonation) {
          clearImpersonationCookies(response);
        }
        return response;
      }

      if (decoded.banned) {
        const response = protectedUserApiPath
          ? createUserApiErrorResponse(
              requestId,
              cspNonce,
              isHttpsRequest,
              403,
              "ACCOUNT_RESTRICTED",
              "Hesap erisimi kisitlandi."
            )
          : createRedirectResponse(request, requestId, cspNonce, isHttpsRequest, "/auth/restricted?reason=banned");
        if (shouldClearImpersonation) {
          clearImpersonationCookies(response);
        }
        return response;
      }

      if (canAccessSuperAdminPanel(decoded.role)) {
        shouldSeedAdminCsrf = true;
      }
    } catch (error) {
      console.error("JWT decode failed on protected panel route:", error);
      shouldClearImpersonation = shouldClearImpersonation || Boolean(
        request.cookies.get(IMPERSONATION_COOKIE_ALIASES[0])?.value ||
        request.cookies.get(IMPERSONATION_COOKIE_ALIASES[1])?.value
      );
      const response = protectedUserApiPath
        ? createUserApiErrorResponse(
            requestId,
            cspNonce,
            isHttpsRequest,
            401,
            "SESSION_EXPIRED",
            "Oturum dogrulanamadi. Lutfen yeniden giris yapin."
          )
        : createRedirectResponse(
            request,
            requestId,
            cspNonce,
            isHttpsRequest,
            `/auth/signin?reason=session_expired&callbackUrl=${encodeURIComponent(
              `${request.nextUrl.pathname}${request.nextUrl.search}`
            )}`
          );
      if (shouldClearImpersonation) {
        clearImpersonationCookies(response);
      }
      return response;
    }
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (shouldSeedAdminCsrf) {
    const existingCsrfToken = request.cookies.get(ADMIN_CSRF_COOKIE_NAME)?.value;
    response.cookies.set({
      name: ADMIN_CSRF_COOKIE_NAME,
      value: existingCsrfToken || createAdminCsrfToken(),
      httpOnly: false,
      sameSite: "strict",
      // For HTTP-only deployments, forcing Secure prevents the browser from
      // sending the CSRF cookie back and breaks all admin mutations.
      secure: isHttpsRequest,
      path: "/",
    });
  }
  if (shouldClearImpersonation) {
    clearImpersonationCookies(response);
  }
  applySecurityHeaders(response, requestId, cspNonce, isHttpsRequest);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)",
    // Admin API paths can legitimately contain dots (e.g. backup file names); they must
    // never fall out of the IP allowlist / origin / CSRF checks because of the rule above.
    "/api/admin/:path*",
  ],
};
