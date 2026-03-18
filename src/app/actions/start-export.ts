"use server";

import { Prisma } from "@prisma/client";

import { auth } from "@/auth";
import { logAuditEvent } from "@/lib/auth/audit";
import { getRequestMeta } from "@/lib/auth/request-meta";
import { withTenantTransaction } from "@/lib/db/tenant-context";
import { PLANS, resolveSubscriptionTier } from "@/lib/plans";
import { addExportJob } from "@/lib/queue/export-queue";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { getStructuredExportCreditCost, getUnlockContactCreditCost } from "@/lib/constants/pricing";

export async function startExport(args: {
    placeIds: string[];
    format: "csv" | "xlsx" | "json";
    includeEmails?: boolean;
}) {
    const session = await auth();
    if (!session?.user?.id) throw new Error("Oturum acmaniz gerekiyor.");
    const userId = session.user.id;

    const user = await withTenantTransaction(userId, async (tx) =>
        tx.user.findUnique({ where: { id: userId } })
    );
    const tier = resolveSubscriptionTier(user?.subscriptionTier);
    const plan = PLANS[tier] || PLANS.FREE;

    const format = args.format;
    const includeEmails = Boolean(args.includeEmails);
    const uniqueIds = Array.from(new Set(args.placeIds.filter(Boolean))).slice(0, 2000);
    if (uniqueIds.length === 0) throw new Error("Disa aktarilacak kayit bulunamadi.");

    {
        const { ip, userAgent } = await getRequestMeta();
        await logAuditEvent({
            userId,
            action: "EXPORT_REQUEST",
            ip,
            userAgent,
            metadata: { format, includeEmails, placeCount: uniqueIds.length, tier },
        });
    }

    if (!plan.features.export.includes(format)) {
        throw new Error(`${format.toUpperCase()} disa aktarma islemi ${tier} planinda desteklenmiyor.`);
    }

    let unlockCost = 0;
    let lockedLeadIds: string[] = [];

    if (includeEmails) {
        if (!plan.features.emailEnrichment) {
            throw new Error("Maillerle disa aktarma icin Growth veya Business plani gerekir.");
        }
        const lockedLeads = await withTenantTransaction(userId, async (tx) =>
            tx.lead.findMany({
                where: {
                    userId,
                    emailUnlocked: false,
                    place: { googleId: { in: uniqueIds } },
                },
                select: { id: true },
            })
        );
        lockedLeadIds = lockedLeads.map((lead) => lead.id);
        unlockCost = getUnlockContactCreditCost(lockedLeadIds.length);
    }

    const exportCost = getStructuredExportCreditCost(uniqueIds.length);
    const totalCost = exportCost + unlockCost;
    if ((user?.credits ?? 0) < totalCost) {
        throw new Error(
            `Yetersiz bakiye. Bu islem icin ${totalCost} kredi gerekiyor (Export: ${exportCost}, Mail kilidi: ${unlockCost}).`
        );
    }

    await assertWorkerOnline();

    await withTenantTransaction(userId, async (tx: Prisma.TransactionClient) => {
        const updated = await tx.user.updateMany({
            where: { id: userId, credits: { gte: totalCost } },
            data: { credits: { decrement: totalCost } },
        });
        if (updated.count === 0) throw new Error("Yetersiz bakiye.");

        if (lockedLeadIds.length > 0) {
            await tx.lead.updateMany({
                where: { id: { in: lockedLeadIds } },
                data: { emailUnlocked: true, emailUnlockedAt: new Date() },
            });
        }

        await tx.creditTransaction.create({
            data: {
                userId,
                amount: -totalCost,
                type: "EXPORT",
                description: includeEmails
                    ? `${format.toUpperCase()} disa aktarma (mailler dahil)`
                    : `${format.toUpperCase()} disa aktarma`,
                metadata: {
                    format,
                    includeEmails,
                    placeCount: uniqueIds.length,
                    exportCost,
                    unlockCost,
                },
            },
        });
    });

    const jobId = await addExportJob({ placeIds: uniqueIds, format, userId, includeEmails });
    {
        const { ip, userAgent } = await getRequestMeta();
        await logAuditEvent({
            userId,
            action: "EXPORT_JOB_ENQUEUED",
            ip,
            userAgent,
            metadata: { jobId, format, includeEmails, placeCount: uniqueIds.length, unlockCost, exportCost, totalCost },
        });
    }
    return { jobId };
}
