import {
  estimateDeepSearchCredits,
  resolveDeepDiscoveryProfile,
} from "@/lib/search/deep-discovery-config";

const ORIGINAL_ENV = { ...process.env };

describe("deep-discovery-config", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    delete process.env.DEEP_SEARCH_GRID_SIZE_PRO;
    delete process.env.DEEP_SEARCH_MAX_DEPTH_PRO;
    delete process.env.DEEP_SEARCH_GRID_SIZE_CAP;
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("uses aggressive defaults for pro/business discovery", () => {
    const pro = resolveDeepDiscoveryProfile("PRO");
    const business = resolveDeepDiscoveryProfile("BUSINESS");

    expect(pro.gridSize).toBeGreaterThanOrEqual(4);
    expect(pro.maxDepth).toBeGreaterThanOrEqual(2);
    expect(business.gridSize).toBeGreaterThanOrEqual(5);
    expect(business.maxDepth).toBeGreaterThanOrEqual(4);
  });

  it("honors env caps and per-tier overrides", () => {
    process.env.DEEP_SEARCH_GRID_SIZE_CAP = "4";
    process.env.DEEP_SEARCH_GRID_SIZE_PRO = "8";
    process.env.DEEP_SEARCH_MAX_DEPTH_PRO = "3";

    const profile = resolveDeepDiscoveryProfile("PRO");
    expect(profile.gridSize).toBe(4);
    expect(profile.maxDepth).toBe(3);
  });

  it("keeps deep search init cost fixed even when profile is more intensive", () => {
    const profile = resolveDeepDiscoveryProfile("PRO");
    const quote = estimateDeepSearchCredits({
      tier: "PRO",
      profile: {
        gridSize: profile.gridSize,
        maxPagesPerGrid: profile.maxPagesPerGrid,
        maxDepth: profile.maxDepth,
        apiBudget: profile.apiBudget,
      },
    });

    expect(quote.requiredCredits).toBe(25);
    expect(quote.complexityCredits).toBe(0);
    expect(quote.budgetCredits).toBe(0);
  });
});
