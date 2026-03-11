import { describe, expect, it } from "@jest/globals";
import {
  computeWideDiscoveryCanaryBucket,
  resolveWideDiscoveryCanaryPercent,
} from "@/lib/search/wide-discovery-canary";

describe("wide discovery canary helpers", () => {
  it("clamps canary percent to [0, 100]", () => {
    expect(resolveWideDiscoveryCanaryPercent(undefined)).toBe(100);
    expect(resolveWideDiscoveryCanaryPercent("10")).toBe(10);
    expect(resolveWideDiscoveryCanaryPercent("-1")).toBe(0);
    expect(resolveWideDiscoveryCanaryPercent("999")).toBe(100);
    expect(resolveWideDiscoveryCanaryPercent("abc")).toBe(100);
  });

  it("returns deterministic bucket per user", () => {
    const userId = "user-123";
    const first = computeWideDiscoveryCanaryBucket(userId);
    const second = computeWideDiscoveryCanaryBucket(userId);
    expect(first).toBe(second);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(100);
  });

  it("distribution changes across users", () => {
    const first = computeWideDiscoveryCanaryBucket("user-a");
    const second = computeWideDiscoveryCanaryBucket("user-b");
    expect(first).not.toBe(second);
  });
});
