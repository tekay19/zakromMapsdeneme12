import { NextResponse } from "next/server";

type ErrorResponseOptions = {
  status: number;
  code: string;
  message: string;
  headers?: HeadersInit;
  details?: unknown;
  extra?: Record<string, unknown>;
};

type ErrorFromUnknownOptions = {
  status?: number;
  code: string;
  fallbackMessage: string;
  headers?: HeadersInit;
  details?: unknown;
  extra?: Record<string, unknown>;
};

export function jsonError(options: ErrorResponseOptions) {
  const body: Record<string, unknown> = {
    ok: false,
    status: options.status,
    code: options.code,
    message: options.message,
    // Keep the legacy flat field for current clients.
    error: options.message,
    ...(options.extra || {}),
  };

  if (options.details !== undefined) {
    body.details = options.details;
  }

  return NextResponse.json(body, {
    status: options.status,
    headers: options.headers,
  });
}

export function jsonErrorFromUnknown(error: unknown, options: ErrorFromUnknownOptions) {
  const message =
    error instanceof Error && error.message.trim().length > 0
      ? error.message
      : options.fallbackMessage;

  return jsonError({
    status: options.status ?? 500,
    code: options.code,
    message,
    headers: options.headers,
    details: options.details,
    extra: options.extra,
  });
}

export function jsonUnauthorized(message = "Unauthorized", code = "UNAUTHORIZED") {
  return jsonError({ status: 401, code, message });
}

export function jsonForbidden(message = "Forbidden", code = "FORBIDDEN") {
  return jsonError({ status: 403, code, message });
}

export function jsonNotFound(message = "Not found", code = "NOT_FOUND") {
  return jsonError({ status: 404, code, message });
}

export function jsonBadRequest(message = "Invalid request", code = "BAD_REQUEST") {
  return jsonError({ status: 400, code, message });
}

export function jsonConflict(message = "Conflict", code = "CONFLICT") {
  return jsonError({ status: 409, code, message });
}

export function jsonRateLimited(message: string, retryAfter?: string | number, code = "RATE_LIMITED") {
  return jsonError({
    status: 429,
    code,
    message,
    headers: retryAfter !== undefined ? { "Retry-After": String(retryAfter) } : undefined,
  });
}
