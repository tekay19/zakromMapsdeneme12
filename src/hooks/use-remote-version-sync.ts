"use client";

import { useEffect, useRef } from "react";
import type { ClientErrorLikeResponse } from "@/lib/api/client-errors";

type SyncSuccessPayload = {
  ok: true;
  version: string;
  polledAt: string;
};

type SyncPayload = SyncSuccessPayload | (ClientErrorLikeResponse & {
  ok?: boolean;
  version?: string;
  polledAt?: string;
});

type SyncError = {
  status: number;
  code?: string;
  message?: string;
};

type UseRemoteVersionSyncOptions = {
  endpoint: string;
  enabled?: boolean;
  visibleIntervalMs?: number;
  hiddenIntervalMs?: number;
  onVersionChange: (nextVersion: string, previousVersion: string | null) => void | Promise<void>;
  onErrorStatus?: (error: SyncError) => void;
};

function readSyncPayloadCode(payload: SyncPayload | null) {
  if (!payload || !("code" in payload)) {
    return undefined;
  }

  return typeof payload.code === "string" ? payload.code : undefined;
}

function readSyncPayloadMessage(payload: SyncPayload | null) {
  if (!payload) {
    return undefined;
  }

  const errorMessage = "error" in payload && typeof payload.error === "string" ? payload.error : undefined;
  if (errorMessage) {
    return errorMessage;
  }

  const message = "message" in payload && typeof payload.message === "string" ? payload.message : undefined;
  return message;
}

export function useRemoteVersionSync({
  endpoint,
  enabled = true,
  visibleIntervalMs = 12_000,
  hiddenIntervalMs = 45_000,
  onVersionChange,
  onErrorStatus,
}: UseRemoteVersionSyncOptions) {
  const versionRef = useRef<string | null>(null);
  const onVersionChangeRef = useRef(onVersionChange);
  const onErrorStatusRef = useRef(onErrorStatus);

  useEffect(() => {
    onVersionChangeRef.current = onVersionChange;
  }, [onVersionChange]);

  useEffect(() => {
    onErrorStatusRef.current = onErrorStatus;
  }, [onErrorStatus]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return;
    }

    versionRef.current = null;

    let timerId: number | null = null;
    let abortController: AbortController | null = null;
    let inFlight = false;
    let disposed = false;

    const nextInterval = () =>
      document.visibilityState === "visible" ? visibleIntervalMs : hiddenIntervalMs;

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };

    const schedule = (delayMs: number) => {
      if (disposed) {
        return;
      }

      clearTimer();
      timerId = window.setTimeout(() => {
        void poll();
      }, Math.max(1_000, delayMs));
    };

    const poll = async () => {
      if (disposed || inFlight) {
        schedule(nextInterval());
        return;
      }

      inFlight = true;
      abortController = new AbortController();
      let retryDelayMs: number | null = null;

      try {
        const response = await fetch(endpoint, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          signal: abortController.signal,
        });

        const payload = (await response.json().catch(() => null)) as SyncPayload | null;

        if (!response.ok) {
          if (response.status === 429) {
            const retryAfterHeader = Number(response.headers.get("Retry-After"));
            if (Number.isFinite(retryAfterHeader) && retryAfterHeader > 0) {
              retryDelayMs = retryAfterHeader * 1_000;
            }
          }

          console.warn("[remote-version-sync] endpoint returned non-ok status", {
            endpoint,
            status: response.status,
            code: readSyncPayloadCode(payload),
            message: readSyncPayloadMessage(payload),
          });
          onErrorStatusRef.current?.({
            status: response.status,
            code: readSyncPayloadCode(payload),
            message: readSyncPayloadMessage(payload),
          });
          return;
        }

        const nextVersion = typeof payload?.version === "string" ? payload.version : "";
        if (!nextVersion) {
          return;
        }

        if (versionRef.current === null) {
          versionRef.current = nextVersion;
          return;
        }

        if (versionRef.current !== nextVersion) {
          const previousVersion = versionRef.current;
          versionRef.current = nextVersion;
          await onVersionChangeRef.current(nextVersion, previousVersion);
        }
      } catch (error) {
        if (disposed) {
          return;
        }

        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }

        console.warn("[remote-version-sync] polling failed", {
          endpoint,
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        inFlight = false;
        abortController = null;

        if (!disposed) {
          schedule(retryDelayMs ?? nextInterval());
        }
      }
    };

    const handleVisibilityChange = () => {
      schedule(document.visibilityState === "visible" ? 0 : hiddenIntervalMs);
    };

    schedule(0);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      clearTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      abortController?.abort();
    };
  }, [enabled, endpoint, hiddenIntervalMs, visibleIntervalMs]);
}
