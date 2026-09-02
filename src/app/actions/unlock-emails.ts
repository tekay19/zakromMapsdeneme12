"use server";

import { auth } from "@/auth";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { addEnrichmentJob } from "@/lib/queue/enrichment-queue";
import { initEnrichmentProgress, setEnrichmentFailed } from "@/lib/queue/enrichment-progress";
import { randomUUID } from "crypto";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";
import { redis } from "@/lib/redis";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { withTenantTransaction } from "@/lib/db/tenant-context";
import { getCreditCost, getUnlockContactCreditCost } from "@/lib/constants/pricing";
import { normalizeWebsiteForReuse, readWarmWebsitePayload } from "@/lib/worker/scrape-place";
const STALE_INFLIGHT_RETRY_MINUTES = Math.max(
  5,
  Number(process.env.ENRICHMENT_STALE_RETRY_MINUTES || 12)
);

export type UnlockEmailsResponse = {
  ok: boolean;
  unlocked: number;
  cost: number;
  jobId: string | null;
  enqueued: number;
  skippedFree: number;
  error?: string;
};

export async function unlockEmails(placeIds: string[]): Promise<UnlockEmailsResponse> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { ok: false, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0, error: "Oturum açmanız gerekiyor." };
    }

    const userId = session.user.id;
    const uniqueIds = Array.from(new Set(placeIds.filter(Boolean))).slice(0, 200);
    if (uniqueIds.length === 0) {
      return { ok: true, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0 };
    }

    try {
      await assertWorkerOnline();
    } catch {
      return { ok: false, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0, error: "Arka plan işlem servisi şu an erişilemiyor. Lütfen biraz sonra tekrar deneyin." };
    }

    {
      const { ip, userAgent } = await getRequestMeta();
      await logAuditEvent({
        userId,
        action: "EMAIL_UNLOCK_REQUEST",
        ip,
        userAgent,
        metadata: { placeCount: uniqueIds.length },
      });
    }

    const user = await withTenantTransaction(userId, async (tx) =>
      tx.user.findUnique({
        where: { id: userId },
        select: { credits: true, subscriptionTier: true },
      })
    );
    if (!user) return { ok: false, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0, error: "Kullanıcı bulunamadı." };

    const tier = resolveSubscriptionTier(user.subscriptionTier);
    const plan = PLANS[tier] || PLANS.FREE;

    if (!plan.features.emailEnrichment) {
      return { ok: false, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0, error: "E-posta bulma/kurumsal mail çıkarma bu planınızda yok. Growth veya Business'a geçin." };
    }

    // Only unlock for leads that belong to this user.
    const leads = await withTenantTransaction(userId, async (tx) =>
      tx.lead.findMany({
        where: { userId, place: { googleId: { in: uniqueIds } } },
        select: {
          id: true,
          emailUnlocked: true,
          place: {
            select: {
              id: true,
              googleId: true,
              name: true,
              address: true,
              website: true,
              emails: true,
              scrapeStatus: true,
              scrapeLastAttemptAt: true,
              updatedAt: true,
            },
          },
        },
      })
    );

    const toUnlock = leads.filter((l) => !l.emailUnlocked);
    if (toUnlock.length === 0) {
      return { ok: true, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0 };
    }

    // Smart credit + crawl targeting:
    // - Charge only for fresh crawl targets.
    // - Still enqueue free retries for COMPLETED-without-email and no-website records
    //   (worker can enrich website via Maps details fallback when enabled).
    const mapsDetailsEnabled = process.env.MAPS_DETAILS_SCRAPER_ENABLED !== "false";
    const staleRetryMs = STALE_INFLIGHT_RETRY_MINUTES * 60 * 1000;
    const nowMs = Date.now();
    const freeUnlocks: typeof toUnlock = [];
    const paidUnlocks: typeof toUnlock = [];
    const enrichmentTargets: Array<(typeof toUnlock)[number]["place"]> = [];
    const seenEnrichmentPlaceIds = new Set<string>();

    for (const lead of toUnlock) {
      const place = lead.place;
      let hasEmails = place.emails && place.emails.length > 0;
      const hasWebsite = Boolean(place.website && place.website.trim().length > 0);
      const scrapeStatus = String(place.scrapeStatus || "PENDING").toUpperCase();

      // --- Warm cache check: if we already scraped this site recently, use cached emails ---
      if (!hasEmails && hasWebsite) {
        const normalizedSite = normalizeWebsiteForReuse(place.website!);
        if (normalizedSite) {
          try {
            const warm = await readWarmWebsitePayload(normalizedSite);
            if (warm && warm.emails.length > 0) {
              // Persist cached emails to Place immediately so UI gets data now
              await withTenantTransaction(userId, async (tx) =>
                tx.place.update({
                  where: { id: place.id },
                  data: {
                    emails: warm.emails,
                    emailScores: warm.emailScores || {},
                    socials: warm.socials || {},
                    scrapeStatus: "COMPLETED",
                    scrapeFailureCode: null,
                    scrapeFailureMessage: null,
                    scrapeCompletedAt: new Date(),
                  },
                })
              ).catch(() => { });
              hasEmails = true; // treat as already having emails
            }
          } catch { /* warm cache miss is fine */ }
        }
      }

      const isCompletedWithoutEmail = scrapeStatus === "COMPLETED" && !hasEmails;
      const blockedByInflightStatus = ["QUEUED", "PROCESSING"].includes(scrapeStatus);
      const lastKnownAttemptMs = place.scrapeLastAttemptAt
        ? place.scrapeLastAttemptAt.getTime()
        : place.updatedAt
          ? place.updatedAt.getTime()
          : 0;
      const staleInflight =
        blockedByInflightStatus &&
        lastKnownAttemptMs > 0 &&
        nowMs - lastKnownAttemptMs >= staleRetryMs;

      const canAttemptCrawl =
        !hasEmails &&
        (!blockedByInflightStatus || staleInflight) &&
        (hasWebsite || mapsDetailsEnabled);

      if (canAttemptCrawl && !seenEnrichmentPlaceIds.has(place.id)) {
        enrichmentTargets.push(place);
        seenEnrichmentPlaceIds.add(place.id);
      }

      const isPaidTarget =
        !hasEmails &&
        ["PENDING", "FAILED", "SKIPPED"].includes(scrapeStatus) &&
        hasWebsite;

      if (isPaidTarget) {
        paidUnlocks.push(lead);
        continue;
      }

      if (hasEmails || isCompletedWithoutEmail || !hasWebsite) {
        freeUnlocks.push(lead);
        continue;
      }

      freeUnlocks.push(lead);
    }

    const cost = getUnlockContactCreditCost(paidUnlocks.length);

    if (cost > 0 && user.credits < cost) {
      return {
        ok: false, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0,
        error: `Yetersiz bakiye. Kazılacak ${paidUnlocks.length} site için ${cost} kredi gerekiyor (${freeUnlocks.length} site ücretsiz açılacak).`,
      };
    }

    const jobId = randomUUID();
    const unlockedAt = new Date();
    const allUnlockIds = toUnlock.map((l) => l.id);

    try {
      await withTenantTransaction(userId, async (tx: any) => {
        if (cost > 0) {
          const updated = await tx.user.updateMany({
            where: { id: userId, credits: { gte: cost } },
            data: { credits: { decrement: cost } },
          });
          if (updated.count === 0) throw new Error("Yetersiz bakiye.");
        }

        await tx.creditTransaction.create({
          data: {
            userId,
            amount: -cost,
            type: "EMAIL_UNLOCK",
            description: `${toUnlock.length} işletme için e-posta kilidi açıldı (${freeUnlocks.length} ücretsiz, ${paidUnlocks.length} kazıma)`,
            metadata: {
              count: toUnlock.length,
              placeIds: uniqueIds,
              costPerPlace: getCreditCost("UNLOCK_CONTACT"),
              freeUnlockCount: freeUnlocks.length,
              paidUnlockCount: paidUnlocks.length,
            },
          },
        });

        await tx.lead.updateMany({
          where: { id: { in: allUnlockIds } },
          data: { emailUnlocked: true, emailUnlockedAt: unlockedAt },
        });
      });
    } catch (txError: any) {
      return { ok: false, unlocked: 0, cost: 0, jobId: null, enqueued: 0, skippedFree: 0, error: txError?.message || "İşlem sırasında bir hata oluştu." };
    }

    await initEnrichmentProgress(jobId, userId, enrichmentTargets.length, toUnlock.length, cost, {
      targetPlaceIds: enrichmentTargets.map((p) => p.id),
    });

    if (enrichmentTargets.length > 0) {
      await withTenantTransaction(userId, async (tx) =>
        tx.place.updateMany({
          where: { id: { in: enrichmentTargets.map((p) => p.id) } },
          data: {
            scrapeStatus: "QUEUED",
            scrapeFailureCode: null,
            scrapeFailureMessage: null,
          },
        })
      );
    }

    try {
      await Promise.all(
        enrichmentTargets.map((p) =>
          addEnrichmentJob({
            placeId: p.id,
            website: p.website || "",
            name: p.name,
            address: p.address || "",
            jobId,
          })
        )
      );
    } catch (error) {
      await setEnrichmentFailed(jobId, (error as any)?.message || "Enrichment kuyruğa alınamadı.").catch(() => { });
      // Refund credits since enrichment jobs could not be queued
      if (cost > 0) {
        await withTenantTransaction(userId, async (tx: any) => {
          await tx.user.update({ where: { id: userId }, data: { credits: { increment: cost } } });
          await tx.creditTransaction.create({
            data: {
              userId,
              amount: cost,
              type: "EMAIL_UNLOCK_REFUND",
              description: `Kuyruğa eklenemedi — ${paidUnlocks.length} site için iade`,
              metadata: { jobId, reason: "queue_failure", refundedPlaces: paidUnlocks.length },
            },
          });
        }).catch(() => { });
      }
      return { ok: false, unlocked: toUnlock.length, cost: 0, jobId, enqueued: 0, skippedFree: freeUnlocks.length, error: "E-posta işleme kuyruğa eklenemedi." };
    }

    if (enrichmentTargets.length === 0) {
      await redis.set(`job:${jobId}:status`, "completed", "EX", 3600).catch(() => { });
    }

    {
      const { ip, userAgent } = await getRequestMeta();
      await logAuditEvent({
        userId,
        action: "EMAIL_UNLOCK_COMPLETED",
        ip,
        userAgent,
        metadata: {
          unlocked: toUnlock.length,
          cost,
          freeUnlocks: freeUnlocks.length,
          paidUnlocks: paidUnlocks.length,
          enrichmentJobs: enrichmentTargets.length,
          jobId,
        },
      });
    }

    return {
      ok: true,
      unlocked: toUnlock.length,
      cost,
      jobId,
      enqueued: enrichmentTargets.length,
      skippedFree: freeUnlocks.length,
    };
  } catch (unexpectedError: any) {
    // Catch-all: prevents Next.js from surfacing a generic "Server Components render" error
    return {
      ok: false,
      unlocked: 0,
      cost: 0,
      jobId: null,
      enqueued: 0,
      skippedFree: 0,
      error: unexpectedError?.message || "Beklenmeyen bir hata oluştu.",
    };
  }
}
