import { useEffect, useState } from "react";

type PollingOptions = {
  intervalMs?: number;
  enabled?: boolean;
};

type PolledStatusResponse = {
  status?: string | null;
  error?: string | null;
  message?: string | null;
  code?: string | null;
};

export function useJobStatusPolling(
  url: string | null,
  options?: PollingOptions,
) {
  const enabled = options?.enabled !== false;
  const intervalMs = Math.max(500, options?.intervalMs ?? 1200);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url || !enabled) {
      setStatus(null);
      setError(null);
      return;
    }

    let stop = false;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const poll = async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as
          | PolledStatusResponse
          | null;
        if (stop) return;

        setStatus(typeof data?.status === "string" ? data.status : null);
        setError(
          typeof data?.message === "string"
            ? data.message
            : typeof data?.error === "string"
              ? data.error
              : null,
        );

        if (data?.status === "completed" || data?.status === "failed") {
          if (intervalId !== null) {
            clearInterval(intervalId);
          }
        }
      } catch {
        if (stop) return;
      }
    };

    void poll();
    intervalId = setInterval(() => {
      void poll();
    }, intervalMs);

    return () => {
      stop = true;
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
    };
  }, [enabled, intervalMs, url]);

  return { status, error };
}
