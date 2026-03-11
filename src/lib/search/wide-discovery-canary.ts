import { createHash } from "crypto";

export function resolveWideDiscoveryCanaryPercent(envValue: string | undefined): number {
  const raw = Number(envValue ?? 100);
  if (!Number.isFinite(raw)) return 100;
  return Math.min(100, Math.max(0, Math.floor(raw)));
}

export function computeWideDiscoveryCanaryBucket(userId: string): number {
  const hash = createHash("sha256").update(userId).digest("hex");
  const value = Number.parseInt(hash.slice(0, 8), 16);
  return value % 100;
}
