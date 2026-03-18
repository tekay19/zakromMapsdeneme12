import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { matchesWebsiteDomain, validateEmails } from "@/lib/email-validator";
import type { Scraper, ScrapeOutcome } from "@/lib/scraper";
import type { EmailEvidenceMap, EmailEvidenceSource, SearchFallbackResult } from "@/lib/scraper/providers/types";
import { recordScraperKpiEvent } from "@/lib/scraper/metrics";
import { normalizeFailureCode } from "@/lib/scraper/status";
import { createHash } from "crypto";

type ScrapePersistResult = {
    outcome: ScrapeOutcome;
    emails: string[];
    emailScores: Record<string, number>;
    socials: Record<string, string>;
};

type WarmWebsitePayload = {
    emails: string[];
    emailScores: Record<string, number>;
    socials: Record<string, string>;
    provider?: string;
    durationMs?: number;
};

const DEFAULT_WARM_REUSE_TTL_SECONDS = 60 * 60 * 6;
const DEFAULT_MIN_EMAIL_SCORE = 35;
const DEFAULT_SOCIAL_FALLBACK_MAX_URLS = 2;
const DEFAULT_SOCIAL_FALLBACK_TARGET_EMAILS = 2;
const DEFAULT_SEARCH_FALLBACK_TARGET_EMAILS = 1;
const DEFAULT_SEARCH_FALLBACK_MAX_QUERIES = 2;
const LOGIN_WALLED_PLATFORMS = new Set(["instagram", "facebook", "twitter", "x", "tiktok"]);
const SOCIAL_PLATFORM_PRIORITY = ["linkedin", "youtube", "pinterest", "github"];

export function normalizeWebsiteForReuse(input: string): string | null {
    const raw = (input || "").trim();
    if (!raw) return null;
    const withProtocol = raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`;
    try {
        const parsed = new URL(withProtocol);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
        if (!host) return null;
        return host;
    } catch {
        return null;
    }
}

function buildWarmWebsiteCacheKey(normalizedWebsite: string): string {
    const hash = createHash("sha256").update(normalizedWebsite).digest("hex");
    return `scrape:warm:v1:${hash}`;
}

function parseBoundedScore(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, Math.min(100, Math.floor(parsed)));
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
}

function sanitizeSearchQueryToken(value: string | null | undefined, maxLength = 120): string {
    return String(value || "")
        .replace(/["“”]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maxLength);
}

function extractWebsiteHost(input: string | null | undefined): string | null {
    const normalized = normalizeHttpUrl(input || "");
    if (!normalized) return null;
    try {
        return new URL(normalized).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
        return null;
    }
}

function buildSearchFallbackQueries(args: {
    website: string;
    placeName?: string | null;
    placeAddress?: string | null;
    maxQueries: number;
}): string[] {
    if (args.maxQueries <= 0) return [];

    const host = extractWebsiteHost(args.website);
    const name = sanitizeSearchQueryToken(args.placeName, 90);
    const address = sanitizeSearchQueryToken(args.placeAddress, 120);
    const addressParts = address
        .split(",")
        .map((value) => sanitizeSearchQueryToken(value, 48))
        .filter(Boolean);
    const location = addressParts.length > 0 ? addressParts.slice(-2).join(" ") : "";
    const businessHint = [name ? `"${name}"` : "", location ? `"${location}"` : ""].filter(Boolean).join(" ");

    const queries = [
        host ? `site:${host} email e-posta iletisim contact` : "",
        [businessHint, host ? host : "", "email e-posta iletisim contact"].filter(Boolean).join(" ").trim(),
    ];

    return Array.from(new Set(queries.filter((value) => value.trim().length > 0))).slice(0, args.maxQueries);
}

function mergeDiagnostics(
    base: Record<string, unknown> | undefined,
    incoming: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
    if (!base && !incoming) return undefined;
    return { ...(base || {}), ...(incoming || {}) };
}

function filterEmailEvidenceMap(
    emailEvidence: EmailEvidenceMap | undefined,
    acceptedEmails: Set<string>
): EmailEvidenceMap {
    const filtered: EmailEvidenceMap = {};
    if (!emailEvidence || typeof emailEvidence !== "object") return filtered;
    for (const [email, sources] of Object.entries(emailEvidence)) {
        const normalized = email.toLowerCase();
        if (!acceptedEmails.has(normalized) || !Array.isArray(sources)) continue;
        filtered[normalized] = Array.from(new Set(sources.filter((source): source is EmailEvidenceSource => typeof source === "string")));
    }
    return filtered;
}

function mergeSearchFallbackEvidence(base: EmailEvidenceMap, incoming: EmailEvidenceMap | undefined): EmailEvidenceMap {
    const merged: EmailEvidenceMap = { ...base };
    if (!incoming || typeof incoming !== "object") return merged;
    for (const [email, sources] of Object.entries(incoming)) {
        if (!Array.isArray(sources) || sources.length === 0) continue;
        const normalized = email.toLowerCase();
        const next = new Set<EmailEvidenceSource>(merged[normalized] || []);
        for (const source of sources) {
            if (typeof source === "string" && source.trim().length > 0) next.add(source);
        }
        merged[normalized] = Array.from(next);
    }
    return merged;
}

function normalizeSearchFallbackEmails(
    emails: string[] | undefined,
    website: string
): string[] {
    const accepted = new Set<string>();
    for (const email of Array.isArray(emails) ? emails : []) {
        if (typeof email !== "string") continue;
        const normalized = email.trim().toLowerCase();
        if (!normalized) continue;
        if (!matchesWebsiteDomain(normalized, website)) continue;
        accepted.add(normalized);
    }
    return Array.from(accepted);
}

function normalizeHttpUrl(input: string): string | null {
    const raw = (input || "").trim();
    if (!raw) return null;
    const withProtocol = raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`;
    try {
        const parsed = new URL(withProtocol);
        if (!parsed.hostname) return null;
        parsed.hash = "";
        return parsed.toString();
    } catch {
        return null;
    }
}

function normalizeHost(input: string): string | null {
    const normalized = normalizeHttpUrl(input);
    if (!normalized) return null;
    try {
        return new URL(normalized).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
        return null;
    }
}

function mergeSocialMaps(base: Record<string, string>, incoming: Record<string, string> | undefined): Record<string, string> {
    const merged: Record<string, string> = { ...base };
    if (!incoming || typeof incoming !== "object") return merged;
    for (const [key, value] of Object.entries(incoming)) {
        if (typeof value !== "string" || value.trim().length === 0) continue;
        if (!merged[key]) merged[key] = value.trim();
    }
    return merged;
}

function mergeEmailEvidenceMaps(base: EmailEvidenceMap | undefined, incoming: EmailEvidenceMap | undefined): EmailEvidenceMap {
    const merged: EmailEvidenceMap = {};
    const apply = (value: EmailEvidenceMap | undefined) => {
        if (!value || typeof value !== "object") return;
        for (const [email, sources] of Object.entries(value)) {
            if (!Array.isArray(sources)) continue;
            const key = email.toLowerCase();
            const current = new Set<EmailEvidenceSource>(merged[key] || []);
            for (const source of sources) {
                if (typeof source === "string" && source.trim().length > 0) current.add(source as EmailEvidenceSource);
            }
            merged[key] = Array.from(current);
        }
    };
    apply(base);
    apply(incoming);
    return merged;
}

function resolveSocialFallbackUrls(args: {
    website: string;
    socials: Record<string, string>;
    maxUrls: number;
}): string[] {
    if (args.maxUrls <= 0) return [];
    if (!args.socials || typeof args.socials !== "object") return [];

    const primaryHost = normalizeHost(args.website);
    const candidates = Object.entries(args.socials)
        .map(([platform, value]) => {
            const platformLower = platform.trim().toLowerCase();
            if (LOGIN_WALLED_PLATFORMS.has(platformLower)) return null;

            const normalizedUrl = typeof value === "string" ? normalizeHttpUrl(value) : null;
            if (!normalizedUrl) return null;

            const host = normalizeHost(normalizedUrl);
            if (!host) return null;
            if (primaryHost && host === primaryHost) return null;

            const rankRaw = SOCIAL_PLATFORM_PRIORITY.indexOf(platformLower);
            const rank = rankRaw >= 0 ? rankRaw : 999;
            return { normalizedUrl, rank };
        })
        .filter((item): item is { normalizedUrl: string; rank: number } => Boolean(item))
        .sort((a, b) => a.rank - b.rank);

    const unique: string[] = [];
    const seen = new Set<string>();
    for (const item of candidates) {
        if (seen.has(item.normalizedUrl)) continue;
        seen.add(item.normalizedUrl);
        unique.push(item.normalizedUrl);
        if (unique.length >= args.maxUrls) break;
    }
    return unique;
}

export async function readWarmWebsitePayload(normalizedWebsite: string): Promise<WarmWebsitePayload | null> {
    try {
        const raw = await redis.get(buildWarmWebsiteCacheKey(normalizedWebsite));
        if (!raw) return null;
        const parsed = JSON.parse(raw) as WarmWebsitePayload;
        if (!Array.isArray(parsed.emails)) return null;
        return {
            emails: parsed.emails.filter((value) => typeof value === "string"),
            emailScores:
                parsed.emailScores && typeof parsed.emailScores === "object"
                    ? (parsed.emailScores as Record<string, number>)
                    : {},
            socials:
                parsed.socials && typeof parsed.socials === "object"
                    ? (parsed.socials as Record<string, string>)
                    : {},
            provider: typeof parsed.provider === "string" ? parsed.provider : undefined,
            durationMs: Number.isFinite(Number(parsed.durationMs)) ? Number(parsed.durationMs) : undefined,
        };
    } catch {
        return null;
    }
}

async function writeWarmWebsitePayload(normalizedWebsite: string, payload: WarmWebsitePayload) {
    const ttlSeconds = Math.max(
        300,
        Math.floor(Number(process.env.SCRAPE_WARM_REUSE_TTL_SECONDS || DEFAULT_WARM_REUSE_TTL_SECONDS))
    );
    try {
        await redis.set(buildWarmWebsiteCacheKey(normalizedWebsite), JSON.stringify(payload), "EX", ttlSeconds);
    } catch {
        // Best effort cache write.
    }
}

export async function scrapeAndPersistPlace(args: {
    placeId: string;
    website: string | null | undefined;
    placeName?: string | null | undefined;
    placeAddress?: string | null | undefined;
    scraper: Scraper;
    minEmailScore?: number;
}): Promise<ScrapePersistResult> {
    const defaultMinScore = parseBoundedScore(process.env.ENRICHMENT_MIN_EMAIL_SCORE, DEFAULT_MIN_EMAIL_SCORE);
    const minScore =
        typeof args.minEmailScore === "number"
            ? Math.max(0, Math.min(100, Math.floor(args.minEmailScore)))
            : defaultMinScore;
    const website = (args.website || "").trim();
    const normalizedWebsite = normalizeWebsiteForReuse(website);

    if (!website) {
        const outcome: ScrapeOutcome = {
            ok: false,
            emails: [],
            socials: {},
            metaTitle: "",
            metaDescription: "",
            pagesVisited: 0,
            durationMs: 0,
            retryable: false,
            failureCode: "NO_WEBSITE",
            failureMessage: "Website missing for enrichment.",
            fromCache: false,
            status: "SKIPPED",
        };

        await prisma.place.update({
            where: { id: args.placeId },
            data: {
                scrapeStatus: "SKIPPED",
                scrapeFailureCode: "NO_WEBSITE",
                scrapeFailureMessage: outcome.failureMessage,
                scrapeDurationMs: 0,
                scrapeCompletedAt: new Date(),
            },
        });

        return { outcome, emails: [], emailScores: {}, socials: {} };
    }

    await prisma.place.update({
        where: { id: args.placeId },
        data: {
            scrapeStatus: "PROCESSING",
            scrapeLastAttemptAt: new Date(),
            scrapeAttemptCount: { increment: 1 },
        },
    });

    if (normalizedWebsite) {
        const warm = await readWarmWebsitePayload(normalizedWebsite);
        if (warm) {
            const emails = Array.isArray(warm.emails) ? warm.emails : [];
            const emailScores =
                warm.emailScores && typeof warm.emailScores === "object"
                    ? warm.emailScores
                    : {};
            const socials =
                warm.socials && typeof warm.socials === "object"
                    ? warm.socials
                    : {};

            const outcome: ScrapeOutcome = {
                ok: true,
                emails,
                socials,
                metaTitle: "",
                metaDescription: "",
                pagesVisited: 0,
                durationMs: Math.max(1, Math.floor(Number(warm.durationMs || 1))),
                retryable: false,
                failureCode: null,
                failureMessage: null,
                fromCache: true,
                status: "COMPLETED",
                provider: warm.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
                stagesUsed: ["warm_reuse"],
                stage1DurationMs: 0,
                stage2DurationMs: 0,
                costEstimateUsd: 0,
            };

            await prisma.place.update({
                where: { id: args.placeId },
                data: {
                    emails,
                    emailScores,
                    socials,
                    scrapeStatus: "COMPLETED",
                    scrapeFailureCode: null,
                    scrapeFailureMessage: null,
                    scrapeDurationMs: Math.max(0, Math.floor(outcome.durationMs || 0)),
                    scrapeCompletedAt: new Date(),
                },
            });

            await recordScraperKpiEvent({
                provider: outcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
                foundEmailCount: emails.length,
                validEmailCount: emails.length,
                estimatedCostUsd: 0,
                firstEmailLatencyMs: emails.length > 0 ? outcome.durationMs : undefined,
            }).catch(() => { });

            return { outcome, emails, emailScores, socials };
        }
    }

    const outcome = await args.scraper.scrapeWebsite(website);

    if (!outcome.ok) {
        await prisma.place.update({
            where: { id: args.placeId },
            data: {
                scrapeStatus: "FAILED",
                scrapeFailureCode: normalizeFailureCode(outcome.failureCode || "UNKNOWN"),
                scrapeFailureMessage: outcome.failureMessage || "Scrape failed.",
                scrapeDurationMs: Math.max(0, Math.floor(outcome.durationMs || 0)),
            },
        });

        await recordScraperKpiEvent({
            provider: outcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
            foundEmailCount: Array.isArray(outcome.emails) ? outcome.emails.length : 0,
            validEmailCount: 0,
            estimatedCostUsd: Number(outcome.costEstimateUsd || 0),
            retryAttempted: Boolean(outcome.retryable),
            retryWasted: false,
        }).catch(() => { });

        return { outcome, emails: [], emailScores: {}, socials: {} };
    }

    let finalOutcome = outcome;
    const socialFallbackEnabled = process.env.SCRAPE_SOCIAL_FALLBACK_ENABLED !== "false";
    if (socialFallbackEnabled) {
        const targetEmails = parsePositiveInt(
            process.env.SCRAPE_SOCIAL_FALLBACK_TARGET_EMAILS,
            DEFAULT_SOCIAL_FALLBACK_TARGET_EMAILS
        );
        const maxSocialFallbackUrls = parsePositiveInt(
            process.env.SCRAPE_SOCIAL_FALLBACK_MAX_URLS,
            DEFAULT_SOCIAL_FALLBACK_MAX_URLS
        );
        const baseEmails = Array.isArray(finalOutcome.emails) ? finalOutcome.emails : [];
        if (baseEmails.length < targetEmails && maxSocialFallbackUrls > 0) {
            const fallbackUrls = resolveSocialFallbackUrls({
                website,
                socials: finalOutcome.socials || {},
                maxUrls: maxSocialFallbackUrls,
            });
            if (fallbackUrls.length > 0) {
                const mergedEmails = new Set<string>(baseEmails.filter((value) => typeof value === "string"));
                let mergedSocials = mergeSocialMaps(finalOutcome.socials || {}, undefined);
                let mergedEvidence = mergeEmailEvidenceMaps(finalOutcome.emailEvidence, undefined);
                const mergedStages = new Set<string>(
                    Array.isArray(finalOutcome.stagesUsed)
                        ? finalOutcome.stagesUsed.filter((value): value is string => typeof value === "string")
                        : []
                );
                let mergedDurationMs = Math.max(0, Math.floor(Number(finalOutcome.durationMs || 0)));
                let mergedPagesVisited = Math.max(0, Math.floor(Number(finalOutcome.pagesVisited || 0)));
                let mergedCostEstimateUsd = Math.max(0, Number(finalOutcome.costEstimateUsd || 0));

                for (const fallbackUrl of fallbackUrls) {
                    if (mergedEmails.size >= targetEmails) break;
                    const fallbackOutcome = await args.scraper.scrapeWebsite(fallbackUrl);
                    if (!fallbackOutcome.ok) continue;

                    for (const email of fallbackOutcome.emails || []) {
                        if (typeof email === "string" && email.trim().length > 0) mergedEmails.add(email.trim().toLowerCase());
                    }
                    mergedSocials = mergeSocialMaps(mergedSocials, fallbackOutcome.socials || {});
                    mergedEvidence = mergeEmailEvidenceMaps(mergedEvidence, fallbackOutcome.emailEvidence);
                    if (Array.isArray(fallbackOutcome.stagesUsed)) {
                        for (const stage of fallbackOutcome.stagesUsed) {
                            if (typeof stage === "string" && stage.trim().length > 0) mergedStages.add(stage.trim());
                        }
                    }
                    mergedStages.add("social_fallback");
                    mergedDurationMs += Math.max(0, Math.floor(Number(fallbackOutcome.durationMs || 0)));
                    mergedPagesVisited += Math.max(0, Math.floor(Number(fallbackOutcome.pagesVisited || 0)));
                    mergedCostEstimateUsd += Math.max(0, Number(fallbackOutcome.costEstimateUsd || 0));
                }

                finalOutcome = {
                    ...finalOutcome,
                    emails: Array.from(mergedEmails),
                    socials: mergedSocials,
                    emailEvidence: mergedEvidence,
                    stagesUsed: Array.from(mergedStages),
                    durationMs: mergedDurationMs,
                    pagesVisited: mergedPagesVisited,
                    costEstimateUsd: mergedCostEstimateUsd,
                };
            }
        }
    }

    const searchFallbackEnabled = process.env.SCRAPE_SEARCH_FALLBACK_ENABLED !== "false";
    const searchFallbackTargetEmails = parsePositiveInt(
        process.env.SCRAPE_SEARCH_FALLBACK_TARGET_EMAILS,
        DEFAULT_SEARCH_FALLBACK_TARGET_EMAILS
    );
    const searchFallbackMaxQueries = parsePositiveInt(
        process.env.SCRAPE_SEARCH_FALLBACK_MAX_QUERIES,
        DEFAULT_SEARCH_FALLBACK_MAX_QUERIES
    );

    if (searchFallbackEnabled && searchFallbackTargetEmails > 0 && typeof (args.scraper as any).searchFallback === "function") {
        const baseEmails = Array.isArray(finalOutcome.emails) ? finalOutcome.emails : [];
        if (baseEmails.length < searchFallbackTargetEmails) {
            const fallbackQueries = buildSearchFallbackQueries({
                website,
                placeName: args.placeName,
                placeAddress: args.placeAddress,
                maxQueries: searchFallbackMaxQueries,
            });

            if (fallbackQueries.length > 0) {
                const mergedEmails = new Set<string>(baseEmails.filter((value) => typeof value === "string").map((value) => value.trim().toLowerCase()).filter(Boolean));
                let mergedSocials = mergeSocialMaps(finalOutcome.socials || {}, undefined);
                let mergedEvidence = mergeEmailEvidenceMaps(finalOutcome.emailEvidence, undefined);
                let mergedDiagnostics = mergeDiagnostics(finalOutcome.diagnostics, undefined);
                const mergedStages = new Set<string>(
                    Array.isArray(finalOutcome.stagesUsed)
                        ? finalOutcome.stagesUsed.filter((value): value is string => typeof value === "string")
                        : []
                );
                let mergedDurationMs = Math.max(0, Math.floor(Number(finalOutcome.durationMs || 0)));
                let mergedPagesVisited = Math.max(0, Math.floor(Number(finalOutcome.pagesVisited || 0)));

                const fallbackResults = await Promise.all(
                    fallbackQueries.map(async (query) => {
                        try {
                            return {
                                query,
                                result: await args.scraper.searchFallback(query),
                            };
                        } catch {
                            return {
                                query,
                                result: {
                                    emails: [],
                                    socials: {},
                                    emailEvidence: {},
                                    diagnostics: undefined,
                                    providersUsed: [],
                                    durationMs: 0,
                                    pagesVisited: 0,
                                } as SearchFallbackResult,
                            };
                        }
                    })
                );

                const queryDiagnostics: Array<Record<string, unknown>> = [];

                for (const entry of fallbackResults) {
                    const fallbackResult = entry.result;
                    const acceptedEmails = normalizeSearchFallbackEmails(fallbackResult.emails, website);
                    const acceptedEmailSet = new Set<string>(acceptedEmails);
                    const acceptedEvidence = filterEmailEvidenceMap(fallbackResult.emailEvidence, acceptedEmailSet);

                    for (const email of acceptedEmails) {
                        mergedEmails.add(email);
                    }
                    mergedSocials = mergeSocialMaps(mergedSocials, fallbackResult.socials || {});
                    mergedEvidence = mergeSearchFallbackEvidence(mergedEvidence, acceptedEvidence);
                    mergedDurationMs += Math.max(0, Math.floor(Number(fallbackResult.durationMs || 0)));
                    mergedPagesVisited += Math.max(0, Math.floor(Number(fallbackResult.pagesVisited || 0)));
                    queryDiagnostics.push({
                        query: entry.query,
                        acceptedEmails: acceptedEmails.length,
                        rawEmails: Array.isArray(fallbackResult.emails) ? fallbackResult.emails.length : 0,
                        providersUsed: Array.isArray(fallbackResult.providersUsed) ? fallbackResult.providersUsed : [],
                    });
                }

                if (queryDiagnostics.some((item) => Number(item.acceptedEmails || 0) > 0)) {
                    mergedStages.add("search_fallback");
                }

                mergedDiagnostics = mergeDiagnostics(mergedDiagnostics, {
                    searchFallback: {
                        queries: queryDiagnostics,
                    },
                });

                finalOutcome = {
                    ...finalOutcome,
                    emails: Array.from(mergedEmails),
                    socials: mergedSocials,
                    emailEvidence: mergedEvidence,
                    diagnostics: mergedDiagnostics,
                    stagesUsed: Array.from(mergedStages),
                    durationMs: mergedDurationMs,
                    pagesVisited: mergedPagesVisited,
                };
            }
        }
    }

    const validated = await validateEmails(finalOutcome.emails || [], website, minScore, finalOutcome.emailEvidence);
    const emails = validated.map((item) => item.email);
    const emailScores = validated.reduce((acc: Record<string, number>, current) => {
        acc[current.email] = current.score;
        return acc;
    }, {});
    const socials = finalOutcome.socials || {};

    if (emails.length === 0) {
        const failureMessage = "No valid email found on the target website.";
        const failedOutcome: ScrapeOutcome = {
            ...finalOutcome,
            ok: false,
            emails: [],
            failureCode: "NO_VALID_EMAIL",
            failureMessage,
            retryable: false,
            status: "FAILED",
        };

        await prisma.place.update({
            where: { id: args.placeId },
            data: {
                emails: [],
                emailScores: {},
                socials,
                scrapeStatus: "FAILED",
                scrapeFailureCode: "NO_VALID_EMAIL",
                scrapeFailureMessage: failureMessage,
                scrapeDurationMs: Math.max(0, Math.floor(finalOutcome.durationMs || 0)),
                scrapeCompletedAt: new Date(),
            },
        });

        await recordScraperKpiEvent({
            provider: finalOutcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
            foundEmailCount: Array.isArray(finalOutcome.emails) ? finalOutcome.emails.length : 0,
            validEmailCount: 0,
            estimatedCostUsd: Number(finalOutcome.costEstimateUsd || 0),
        }).catch(() => { });

        return { outcome: failedOutcome, emails: [], emailScores: {}, socials };
    }

    await prisma.place.update({
        where: { id: args.placeId },
        data: {
            emails,
            emailScores,
            socials,
            scrapeStatus: "COMPLETED",
            scrapeFailureCode: null,
            scrapeFailureMessage: null,
            scrapeDurationMs: Math.max(0, Math.floor(finalOutcome.durationMs || 0)),
            scrapeCompletedAt: new Date(),
        },
    });

    await recordScraperKpiEvent({
        provider: finalOutcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
        foundEmailCount: Array.isArray(finalOutcome.emails) ? finalOutcome.emails.length : 0,
        validEmailCount: emails.length,
        estimatedCostUsd: Number(finalOutcome.costEstimateUsd || 0),
        firstEmailLatencyMs: emails.length > 0 ? finalOutcome.durationMs : undefined,
    }).catch(() => { });

    if (normalizedWebsite) {
        await writeWarmWebsitePayload(normalizedWebsite, {
            emails,
            emailScores,
            socials,
            provider: finalOutcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
            durationMs: finalOutcome.durationMs,
        });
    }

    return { outcome: finalOutcome, emails, emailScores, socials };
}
