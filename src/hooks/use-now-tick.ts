"use client";

import { useEffect, useState } from "react";

export function useNowTick(enabled: boolean, intervalMs: number = 1000): number {
  const safeIntervalMs = Math.max(250, Math.floor(Number(intervalMs) || 1000));
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, safeIntervalMs);
    return () => clearInterval(timer);
  }, [enabled, safeIntervalMs]);

  return nowMs;
}
