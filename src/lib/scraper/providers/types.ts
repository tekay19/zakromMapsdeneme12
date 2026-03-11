import type { Viewport } from "@/lib/grid-generator";
import type { ScrapeFailureCode, ScrapeStatus } from "@/lib/scraper/status";

export interface ScrapedPlace {
  googleId: string;
  name: string;
  latitude: number;
  longitude: number;
  address?: string;
  phone?: string;
  website?: string;
  rating?: number;
  userRatingsTotal?: number;
  types?: string[];
  imgUrl?: string;
}

export type PlaceDetailsResult = {
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  url?: string | null;
  placeId?: string | null;
};

export interface SearchFallbackResult {
  emails: string[];
  socials: Record<string, string>;
}

export type EmailEvidenceSource =
  | "json_ld"
  | "mailto"
  | "visible_text"
  | "obfuscated_text"
  | "cloudflare_cfemail"
  | "script_concat"
  | "contact_page_bonus";

export type EmailEvidenceMap = Record<string, EmailEvidenceSource[]>;

export type ProviderScrapeOutcome = {
  ok: boolean;
  emails: string[];
  socials: Record<string, string>;
  metaTitle?: string;
  metaDescription?: string;
  emailEvidence?: EmailEvidenceMap;
  diagnostics?: Record<string, unknown>;
  stagesUsed?: string[];
  stage1DurationMs?: number;
  stage2DurationMs?: number;
  costEstimateUsd?: number;
  pagesVisited: number;
  durationMs: number;
  retryable: boolean;
  failureCode: ScrapeFailureCode | null;
  failureMessage: string | null;
  status: ScrapeStatus;
};

export type ScrapeProviderContext = {
  scanId?: string;
  jobId?: string;
  timeoutMs?: number;
};

export interface ScrapeProvider {
  readonly name: string;

  scrapeWebsite(url: string, context?: ScrapeProviderContext): Promise<ProviderScrapeOutcome>;

  scanRegion(query: string, viewport: Viewport, context?: ScrapeProviderContext): Promise<ScrapedPlace[]>;

  scrapePlaceDetails(googleId: string, context?: ScrapeProviderContext): Promise<PlaceDetailsResult>;

  searchFallback?(query: string, context?: ScrapeProviderContext): Promise<SearchFallbackResult>;
}
