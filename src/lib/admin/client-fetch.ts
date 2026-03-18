"use client";

import { ADMIN_CSRF_COOKIE_NAME, ADMIN_CSRF_HEADER_NAME, type AdminStepUpPayload } from "@/lib/admin/mutation-security";

function readCookie(name: string) {
  if (typeof document === "undefined") {
    return "";
  }

  const cookies = document.cookie ? document.cookie.split("; ") : [];
  const prefix = `${encodeURIComponent(name)}=`;

  for (const item of cookies) {
    if (item.startsWith(prefix)) {
      return decodeURIComponent(item.slice(prefix.length));
    }
  }

  return "";
}

function buildAdminMutationHeaders(headers?: HeadersInit) {
  const csrfToken = readCookie(ADMIN_CSRF_COOKIE_NAME);
  if (!csrfToken) {
    throw new Error("Admin CSRF token bulunamadi.");
  }

  const nextHeaders = new Headers(headers);
  nextHeaders.set(ADMIN_CSRF_HEADER_NAME, csrfToken);

  return nextHeaders;
}

type AdminMutationFetchOptions = Omit<RequestInit, "body"> & {
  json?: Record<string, unknown>;
};

export async function adminMutationFetch(input: RequestInfo | URL, init: AdminMutationFetchOptions = {}) {
  const { json, ...requestInit } = init;
  const headers = buildAdminMutationHeaders(init.headers);
  const nextInit: RequestInit = {
    ...requestInit,
    headers,
    credentials: "same-origin",
  };

  if (json !== undefined) {
    headers.set("Content-Type", "application/json");
    nextInit.body = JSON.stringify(json);
  }

  return fetch(input, nextInit);
}

export function withAdminStepUp(
  payload: Record<string, unknown> | undefined,
  stepUp: AdminStepUpPayload
): Record<string, unknown> {
  return {
    ...(payload || {}),
    stepUp,
  };
}
