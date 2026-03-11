import type { Viewport } from "@/lib/grid-generator";
import { getScrapeProvider } from "@/lib/scraper/provider-factory";
import type { PlaceDetailsResult, ScrapeProvider, ScrapedPlace } from "@/lib/scraper/providers/types";

export type { ScrapedPlace } from "@/lib/scraper/providers/types";

export class ScraperGateway {
  private static instance: ScraperGateway;

  private constructor(private readonly provider: ScrapeProvider = getScrapeProvider()) {}

  public static getInstance() {
    if (!ScraperGateway.instance) {
      ScraperGateway.instance = new ScraperGateway();
    }
    return ScraperGateway.instance;
  }

  public async scanRegion(query: string, viewport: Viewport): Promise<ScrapedPlace[]> {
    return this.provider.scanRegion(query, viewport);
  }

  public async scrapePlaceDetailsByGoogleId(googleId: string): Promise<PlaceDetailsResult> {
    return this.provider.scrapePlaceDetails(googleId);
  }

  public async extractEmailsFromWebsite(url: string): Promise<string[]> {
    const result = await this.provider.scrapeWebsite(url);
    if (!result.ok) return [];
    return result.emails || [];
  }
}

export const scraperGateway = ScraperGateway.getInstance();
