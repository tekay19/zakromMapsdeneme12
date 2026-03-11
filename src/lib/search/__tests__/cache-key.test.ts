import { describe, expect, it } from "@jest/globals";
import { buildGlobalSearchCacheKey, normalizeSearchInput } from "@/lib/search/cache-key";

describe("search cache key normalization", () => {
  it("normalizes Turkish/I variants into canonical cache form", () => {
    expect(normalizeSearchInput("İstanbul")).toBe("istanbul");
    expect(normalizeSearchInput("Istanbul")).toBe("istanbul");
    expect(normalizeSearchInput("ıstanbul")).toBe("istanbul");
  });

  it("strips punctuation and collapses spaces", () => {
    expect(normalizeSearchInput("  Kadıköy, İstanbul!!!  ")).toBe("kadikoy istanbul");
    expect(normalizeSearchInput("Café---Bar")).toBe("cafe bar");
  });

  it("produces same global cache key for semantically same query", () => {
    const cityA = normalizeSearchInput("Kadıköy, İstanbul");
    const cityB = normalizeSearchInput("Kadikoy Istanbul");
    const keywordA = normalizeSearchInput("Döner");
    const keywordB = normalizeSearchInput("Doner");

    const keyA = buildGlobalSearchCacheKey({
      normalizedCity: cityA,
      normalizedKeyword: keywordA,
      deepSearch: true,
    });
    const keyB = buildGlobalSearchCacheKey({
      normalizedCity: cityB,
      normalizedKeyword: keywordB,
      deepSearch: true,
    });

    expect(keyA).toBe(keyB);
  });
});
