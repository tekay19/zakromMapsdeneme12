import { describe, expect, it } from "@jest/globals";
import { resolveSubscriptionTier } from "@/lib/plans";

describe("resolveSubscriptionTier", () => {
  it("maps ENTERPRISE to BUSINESS", () => {
    expect(resolveSubscriptionTier("ENTERPRISE")).toBe("BUSINESS");
    expect(resolveSubscriptionTier("enterprise")).toBe("BUSINESS");
  });

  it("keeps known tiers as-is", () => {
    expect(resolveSubscriptionTier("FREE")).toBe("FREE");
    expect(resolveSubscriptionTier("STARTER")).toBe("STARTER");
    expect(resolveSubscriptionTier("PRO")).toBe("PRO");
    expect(resolveSubscriptionTier("BUSINESS")).toBe("BUSINESS");
  });

  it("falls back to FREE for unknown values", () => {
    expect(resolveSubscriptionTier("VIP")).toBe("FREE");
    expect(resolveSubscriptionTier(null)).toBe("FREE");
  });
});
