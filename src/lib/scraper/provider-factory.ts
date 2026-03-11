import type { ScrapeProvider } from "@/lib/scraper/providers/types";
import { PythonScraperProvider } from "@/lib/scraper/providers/python-scraper";

let singletonProvider: ScrapeProvider | null = null;

export function createScrapeProvider(): ScrapeProvider {
  return new PythonScraperProvider();
}

export function validateScrapeProviderConfig(options?: { strict?: boolean }): void {
  // Python provider (legacy) requires no external API keys
}

export function getScrapeProvider(): ScrapeProvider {
  if (!singletonProvider) {
    singletonProvider = createScrapeProvider();
  }
  return singletonProvider;
}

export function resetScrapeProviderForTests() {
  singletonProvider = null;
}

