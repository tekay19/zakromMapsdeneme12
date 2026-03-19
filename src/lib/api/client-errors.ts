"use client";

export type ClientErrorLikeResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
  code?: string;
  status?: number;
  details?: unknown;
};

export function readClientErrorMessage(
  payload: unknown,
  fallbackMessage: string,
): string {
  if (!payload || typeof payload !== "object") {
    return fallbackMessage;
  }

  const message = (payload as { message?: unknown }).message;
  if (typeof message === "string" && message.trim().length > 0) {
    return message;
  }

  const error = (payload as { error?: unknown }).error;
  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }

  return fallbackMessage;
}

export function readClientErrorCode(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const code = (payload as { code?: unknown }).code;
  return typeof code === "string" && code.trim().length > 0 ? code : undefined;
}

export function readClientErrorStatus(
  response: Response,
  payload: unknown,
): number | undefined {
  if (payload && typeof payload === "object") {
    const status = (payload as { status?: unknown }).status;
    if (typeof status === "number" && Number.isFinite(status)) {
      return status;
    }
  }

  return response.status;
}
