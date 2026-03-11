import { describe, expect, it, beforeEach, afterEach, jest } from "@jest/globals";

const ORIGINAL_ENV = { ...process.env };

describe("scrape provider factory", () => {
  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("uses python provider by default", async () => {
    delete process.env.SCRAPER_PROVIDER;
    const { createScrapeProvider } = await import("@/lib/scraper/provider-factory");
    const provider = createScrapeProvider();
    expect(provider.name).toBe("python");
  });

  it("validateScrapeProviderConfig passes in strict mode", async () => {
    const { validateScrapeProviderConfig } = await import("@/lib/scraper/provider-factory");
    expect(() => validateScrapeProviderConfig({ strict: true })).not.toThrow();
  });

  it("returns singleton instance from getScrapeProvider", async () => {
    const { getScrapeProvider, resetScrapeProviderForTests } = await import("@/lib/scraper/provider-factory");
    resetScrapeProviderForTests();

    const first = getScrapeProvider();
    const second = getScrapeProvider();

    expect(first).toBe(second);
  });
});
