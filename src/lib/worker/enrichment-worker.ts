import { Worker, Job } from "bullmq";
import { redisConnection } from "../queue/config";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { Scraper } from "@/lib/scraper";
import { getScrapeProvider } from "@/lib/scraper/provider-factory";
import { scrapeAndPersistPlace } from "@/lib/worker/scrape-place";
import {
    markEnrichmentProgress,
    issueTargetRefund,
    readEnrichmentOwner,
    isEnrichmentJobCancelled,
    settleEnrichmentTarget,
} from "@/lib/queue/enrichment-progress";
import { recordScraperRetryEvent } from "@/lib/scraper/metrics";
import type { ScrapeStatus } from "@/lib/scraper/status";

const scrapeProvider = getScrapeProvider();
const scraper = new Scraper(scrapeProvider);
function parsePositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
}

const workerConcurrencyRaw = parsePositiveInt(process.env.ENRICHMENT_WORKER_CONCURRENCY, 8);
const workerConcurrencyCap = parsePositiveInt(process.env.ENRICHMENT_WORKER_MAX_CONCURRENCY, 16);
const workerConcurrency = Math.max(1, Math.min(workerConcurrencyRaw, workerConcurrencyCap));
const mapsDetailsFallbackEnabled = process.env.MAPS_DETAILS_SCRAPER_ENABLED !== "false";
const mapsDetailsFallbackMode = (process.env.MAPS_DETAILS_FALLBACK_MODE || "aggressive").trim().toLowerCase();

function getAttemptsRemaining(job: Job) {
    const maxAttempts = Number(job.opts.attempts || 1);
    const usedAttempts = Number(job.attemptsMade || 0) + 1;
    return Math.max(0, maxAttempts - usedAttempts);
}

async function publishPlaceUpdate(
    jobId: string | undefined,
    place: {
        googleId: string;
        phone?: string | null;
        phones?: string[] | null;
        emails?: string[] | null;
        emailScores?: unknown;
        socials?: unknown;
        website?: string | null;
        scrapeStatus?: string | null;
        scrapeFailureCode?: string | null;
    }
) {
    if (!jobId || !place?.googleId) return;
    await redis.publish(
        `search:updates:${jobId}`,
        JSON.stringify([
            {
                place_id: place.googleId,
                emails: place.emails || [],
                emailScores: place.emailScores || {},
                formatted_phone_number:
                    place.phone ||
                    (Array.isArray(place.phones) && place.phones.length > 0 ? place.phones[0] : undefined),
                phones: place.phones || [],
                socials: place.socials || {},
                website: place.website || undefined,
                scrapeStatus: place.scrapeStatus || undefined,
                scrapeFailureCode: place.scrapeFailureCode || undefined,
            },
        ])
    );
}

const worker = new Worker("enrichment-jobs", async (job: Job) => {
    const { placeId, jobId } = job.data as { placeId: string; jobId?: string };

    // A cancelled job already refunded its pending targets; do not deliver (or bill) the work.
    if (jobId && (await isEnrichmentJobCancelled(jobId).catch(() => false))) {
        console.log(`[Enrichment Worker] Job ${jobId} cancelled, skipping place ${placeId}`);
        await prisma.place.updateMany({
            where: { id: placeId, scrapeStatus: "QUEUED" },
            data: { scrapeStatus: "PENDING" },
        }).catch(() => { });
        return { ok: false, status: "CANCELLED", cancelled: true };
    }

    console.log(`[Enrichment Worker] Processing job ${job.id} for place ${placeId}`);

    try {
        const place = await prisma.place.findUnique({
            where: { id: placeId },
            select: { id: true, googleId: true, name: true, website: true, phone: true, address: true },
        });
        if (!place) {
            throw new Error(`Place not found: ${placeId}`);
        }

        let effectiveWebsite = place.website || "";
        const needsMapsDetailsFallback =
            mapsDetailsFallbackEnabled &&
            (
                !effectiveWebsite ||
                (mapsDetailsFallbackMode === "aggressive" && (!place.phone || !place.address))
            );
        if (needsMapsDetailsFallback) {
            const details = await scrapeProvider.scrapePlaceDetails(place.googleId, { jobId });
            const patch: Record<string, string> = {};
            if (details.website && typeof details.website === "string") patch.website = details.website;
            if (!place.phone && details.phone && typeof details.phone === "string") patch.phone = details.phone;
            if (!place.address && details.address && typeof details.address === "string") patch.address = details.address;
            if (Object.keys(patch).length > 0) {
                const updated = await prisma.place.update({ where: { id: placeId }, data: patch });
                effectiveWebsite = updated.website || "";
                await publishPlaceUpdate(jobId, {
                    googleId: updated.googleId,
                    phone: updated.phone,
                    phones: updated.phones || [],
                    emails: updated.emails || [],
                    emailScores: updated.emailScores || {},
                    socials: updated.socials as any,
                    website: updated.website,
                    scrapeStatus: updated.scrapeStatus,
                    scrapeFailureCode: updated.scrapeFailureCode,
                }).catch(() => { });
            }
        }

        let scraped: any = null;

        if (!effectiveWebsite && scrapeProvider.searchFallback) {
            console.warn(`[Enrichment Worker] NO_WEBSITE for place ${placeId}. Running Google Web Fallback...`);
            const fallbackQuery = `${place.name || ""} ${place.address || ""} iletişim email`.trim();
            const fallbackResult = await scrapeProvider.searchFallback(fallbackQuery, { jobId });

            if (fallbackResult.emails.length > 0 || Object.keys(fallbackResult.socials).length > 0) {
                const patch: any = {};
                if (fallbackResult.emails.length > 0) {
                    patch.emails = Array.from(new Set(fallbackResult.emails));
                    const emailScores: any = {};
                    patch.emails.forEach((e: string) => emailScores[e] = 100);
                    patch.emailScores = emailScores;
                }
                if (Object.keys(fallbackResult.socials).length > 0) {
                    patch.socials = fallbackResult.socials;
                }
                patch.scrapeStatus = "COMPLETED";

                await prisma.place.update({ where: { id: placeId }, data: patch });

                scraped = {
                    outcome: { ok: true, status: "COMPLETED", retryable: false, failureCode: null }
                };
            } else {
                scraped = {
                    outcome: { ok: false, status: "FAILED", retryable: false, failureCode: "NO_WEBSITE", failureMessage: "No website and fallback found nothing" }
                };
            }
        } else if (!effectiveWebsite) {
            console.warn(`[Enrichment Worker] NO_WEBSITE for place ${placeId} (${place.googleId}). `);
            scraped = {
                outcome: { ok: false, status: "FAILED", retryable: false, failureCode: "NO_WEBSITE", failureMessage: "No website available" }
            };
        } else {
            scraped = await scrapeAndPersistPlace({
                placeId,
                website: effectiveWebsite,
                placeName: place.name,
                placeAddress: place.address,
                scraper,
            });
        }

        const updatedPlace = await prisma.place.findUnique({
            where: { id: placeId },
            select: {
                googleId: true,
                phone: true,
                phones: true,
                emails: true,
                emailScores: true,
                socials: true,
                website: true,
                scrapeStatus: true,
                scrapeFailureCode: true,
                scrapeFailureMessage: true,
            },
        });

        if (updatedPlace) {
            await publishPlaceUpdate(jobId, updatedPlace).catch(() => { });
        }

        const attemptsRemaining = getAttemptsRemaining(job);

        if (!scraped.outcome.ok && scraped.outcome.retryable && attemptsRemaining > 0) {
            await recordScraperRetryEvent({
                provider: scraped.outcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
                attempted: 1,
                wasted: 0,
            }).catch(() => { });

            await prisma.place.update({
                where: { id: placeId },
                data: { scrapeStatus: "QUEUED" },
            }).catch(() => { });

            throw new Error(
                `[RETRYABLE_SCRAPE_ERROR] ${scraped.outcome.failureCode || "UNKNOWN"}: ${scraped.outcome.failureMessage || "retryable scrape error"}`
            );
        }

        if (jobId) {
            if (!scraped.outcome.ok && scraped.outcome.retryable && attemptsRemaining === 0) {
                await recordScraperRetryEvent({
                    provider: scraped.outcome.provider || (process.env.SCRAPER_PROVIDER || "legacy"),
                    attempted: 1,
                    wasted: 1,
                }).catch(() => { });
            }
            const finalStatus = (updatedPlace?.scrapeStatus || scraped.outcome.status || "FAILED") as ScrapeStatus;
            const withEmail = Boolean(updatedPlace?.emails && updatedPlace.emails.length > 0);
            await settleEnrichmentTarget(jobId, placeId).catch(() => { });
            await markEnrichmentProgress(jobId, finalStatus, withEmail).catch(() => null);

            // When target failed/skipped and no retries left, issue individual refund
            if ((finalStatus === "FAILED" || finalStatus === "SKIPPED") && attemptsRemaining === 0) {
                await processSingleRefund(jobId, placeId).catch((err) => {
                    console.error(`[Enrichment Worker] Single refund failed for job ${jobId}, place ${placeId}:`, err);
                });
            }
        }

        return {
            ok: scraped.outcome.ok,
            status: updatedPlace?.scrapeStatus || scraped.outcome.status,
            failureCode: scraped.outcome.failureCode,
            retryable: scraped.outcome.retryable,
        };
    } catch (error) {
        const message = (error as any)?.message || String(error);
        if (message.includes("[RETRYABLE_SCRAPE_ERROR]")) {
            throw error;
        }

        const attemptsRemaining = getAttemptsRemaining(job);

        await prisma.place.update({
            where: { id: placeId },
            data: {
                scrapeStatus: "FAILED",
                scrapeFailureCode: "UNKNOWN",
                scrapeFailureMessage: message,
            },
        }).catch(() => { });

        if (jobId && attemptsRemaining === 0) {
            await settleEnrichmentTarget(jobId, placeId).catch(() => { });
            await markEnrichmentProgress(jobId, "FAILED", false).catch(() => null);

            // When target failed and no retries left, issue individual refund
            await processSingleRefund(jobId, placeId).catch((err) => {
                console.error(`[Enrichment Worker] Single refund failed for job ${jobId}, place ${placeId}:`, err);
            });
        }

        throw error;
    }
}, {
    connection: redisConnection,
    concurrency: workerConcurrency,
    lockDuration: 120_000,
    stalledInterval: 30_000,
    maxStalledCount: 2,
});

import { getCreditCost } from "@/lib/constants/pricing";

const REFUND_COST_PER_PLACE = getCreditCost("UNLOCK_CONTACT");

async function processSingleRefund(jobId: string, placeId: string) {
    const issued = await issueTargetRefund(jobId, placeId);
    if (!issued) return;

    const userId = await readEnrichmentOwner(jobId);
    if (!userId) return;

    await prisma.$transaction(async (tx: any) => {
        await tx.user.update({
            where: { id: userId },
            data: { credits: { increment: REFUND_COST_PER_PLACE } },
        });

        await tx.creditTransaction.create({
            data: {
                userId,
                amount: REFUND_COST_PER_PLACE,
                type: "EMAIL_UNLOCK_REFUND",
                description: `Başarısız site iadesi (1 site)`,
                metadata: {
                    jobId,
                    placeId,
                    refundAmount: REFUND_COST_PER_PLACE,
                    refundedPlaces: 1,
                    reason: "scrape_failed_or_skipped",
                },
            },
        });
    });

    console.log(`[Enrichment Worker] Refunded ${REFUND_COST_PER_PLACE} credits to user ${userId} for job ${jobId}, place ${placeId}`);
}

export default worker;
