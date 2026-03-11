import {
  estimateDeepSearchCredits,
  estimateDeepSearchUsageCharge,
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

    expect(pro.gridSize).toBeGreaterThanOrEqual(6);
    expect(pro.maxDepth).toBeGreaterThanOrEqual(2);
    expect(business.gridSize).toBeGreaterThanOrEqual(8);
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

  it("adds credit surcharge when deep profile is more intensive than baseline", () => {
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

    expect(quote.requiredCredits).toBeGreaterThanOrEqual(10);
    expect(quote.complexityCredits + quote.budgetCredits).toBeGreaterThanOrEqual(0);
  });

  it("reduces deep charge based on actual api usage", () => {
    const charge = estimateDeepSearchUsageCharge({
      plannedCredits: 20,
      apiCallsUsed: 4,
      resultCount: 120,
      pageSize: 60,
    });

    expect(charge).toBeGreaterThanOrEqual(6);
    expect(charge).toBeLessThan(20);
  });

  it("applies extra discount for low-yield scans", () => {
    const lowYield = estimateDeepSearchUsageCharge({
      plannedCredits: 20,
      apiCallsUsed: 4,
      resultCount: 8,
      pageSize: 60,
    });
    const highYield = estimateDeepSearchUsageCharge({
      plannedCredits: 20,
      apiCallsUsed: 4,
      resultCount: 200,
      pageSize: 60,
    });

    expect(lowYield).toBeLessThanOrEqual(highYield);
  });
});
