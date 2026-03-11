import { adaptDeepPrefillBudget, scoreQuerySpecificity } from "@/lib/search/prefill-policy";

describe("prefill policy", () => {
  it("scores broad single-word queries lower than specific multi-word queries", () => {
    const broad = scoreQuerySpecificity("pizza");
    const specific = scoreQuerySpecificity("24 saat acik pizza beylikduzu");

    expect(specific).toBeGreaterThan(broad);
  });

  it("keeps tier cap when adaptive mode is disabled", () => {
    const budget = adaptDeepPrefillBudget({
      normalizedKeyword: "pizza",
      tierBudget: 12,
      heatScore: 100,
      adaptiveEnabled: false,
    });

    expect(budget).toBe(12);
  });

  it("reduces budget for broad and hot queries when adaptive mode is enabled", () => {
    const budget = adaptDeepPrefillBudget({
      normalizedKeyword: "pizza",
      tierBudget: 12,
      heatScore: 50,
      adaptiveEnabled: true,
    });

    expect(budget).toBeLessThan(12);
    expect(budget).toBeGreaterThanOrEqual(1);
  });
});
