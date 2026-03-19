"use client";

import { ADMIN_CSRF_COOKIE_NAME, ADMIN_CSRF_HEADER_NAME, type AdminStepUpPayload } from "@/lib/admin/mutation-security";
import {
  readClientErrorCode,
  readClientErrorMessage,
  readClientErrorStatus,
  type ClientErrorLikeResponse,
} from "@/lib/api/client-errors";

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

type AdminReadFetchOptions = RequestInit & {
  fallbackMessage?: string;
};

type AdminReadEnvelope<T> = ({ ok?: boolean; data?: T } & ClientErrorLikeResponse) | null;

export class AdminReadError extends Error {
  readonly code?: string;
  readonly status?: number;
  readonly payload?: unknown;

  constructor(message: string, options?: { code?: string; status?: number; payload?: unknown }) {
    super(message);
    this.name = "AdminReadError";
    this.code = options?.code;
    this.status = options?.status;
    this.payload = options?.payload;
  }
}

async function parseJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function toAdminReadError(
  response: Response,
  payload: ClientErrorLikeResponse | null,
  fallbackMessage: string,
) {
  return new AdminReadError(readClientErrorMessage(payload, fallbackMessage), {
    code: readClientErrorCode(payload),
    status: readClientErrorStatus(response, payload),
    payload,
  });
}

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

export async function adminReadFetch<T>(input: RequestInfo | URL, init: AdminReadFetchOptions = {}) {
  const { fallbackMessage = "Admin verisi yuklenemedi.", ...requestInit } = init;
  const response = await fetch(input, {
    cache: "no-store",
    credentials: "same-origin",
    ...requestInit,
  });
  const payload = (await parseJson(response)) as AdminReadEnvelope<T>;

  if (!response.ok || payload?.ok === false) {
    throw toAdminReadError(response, payload, fallbackMessage);
  }

  return (payload && "data" in payload ? payload.data : payload) as T;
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
