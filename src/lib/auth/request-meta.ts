import { headers } from "next/headers";

type RequestLike = {
  headers?: Headers;
  nextUrl?: { pathname?: string };
  url?: string;
};

export async function getRequestMeta(request?: RequestLike | Request | null) {
  try {
    const requestHeaders =
      request && "headers" in request && request.headers
        ? request.headers
        : await headers();
    const h = requestHeaders as Headers;
    const userAgent = h.get("user-agent");
    const forwardedFor = h.get("x-forwarded-for");
    const realIp = h.get("x-real-ip");
    const ip = (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) || realIp || null;
    const requestId = h.get("x-request-id");

    let route: string | null = null;
    if (request && "nextUrl" in request && request.nextUrl?.pathname) {
      route = request.nextUrl.pathname;
    } else if (request && "url" in request && typeof request.url === "string") {
      try {
        route = new URL(request.url).pathname;
      } catch {
        route = null;
      }
    } else {
      route = h.get("x-pathname") || h.get("next-url");
    }

    return { ip, userAgent, requestId, route };
  } catch {
    // No request context (e.g. background worker).
    return {
      ip: null as string | null,
      userAgent: null as string | null,
      requestId: null as string | null,
      route: null as string | null,
    };
  }
}
