import { Job, Worker } from "bullmq";
import ExcelJS from "exceljs";

import { toExportLocation } from "@/lib/export/location";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";

import { redisConnection } from "../queue/config";

const EXPORT_QUEUE_NAME = "export-jobs";

function resolveEmailExportStatus(
  emailUnlocked: boolean,
  emails: string[] | null | undefined,
  scrapeStatus: string | null | undefined,
  includeEmails: boolean
) {
  if (!includeEmails) return "Dahil degil";
  if (!emailUnlocked) return "Kilitli";
  if (Array.isArray(emails) && emails.length > 0) {
    return `${emails.length} mail hazir`;
  }

  const normalizedStatus = String(scrapeStatus || "").trim().toUpperCase();
  if (normalizedStatus === "PROCESSING") return "Taraniyor";
  if (normalizedStatus === "QUEUED" || normalizedStatus === "PENDING") return "Kuyrukta";
  if (normalizedStatus === "FAILED") return "Bulunamadi";
  if (normalizedStatus === "SKIPPED") return "Atlandi";
  return "Acik ama mail yok";
}

const worker = new Worker(
  EXPORT_QUEUE_NAME,
  async (job: Job) => {
    const { placeIds, format, userId, jobId, includeEmails } = job.data as {
      placeIds: string[];
      format: "csv" | "xlsx" | "json";
      userId: string;
      jobId: string;
      includeEmails?: boolean;
    };

    console.log(`Processing export for user ${userId}, job ${job.id}`);

    await redis.set(`export:${jobId}:status`, "processing", "EX", 3600);
    await redis.set(`export:${jobId}:format`, format, "EX", 3600);

    try {
      const uniqueIds = Array.from(new Set((placeIds || []).filter(Boolean))).slice(0, 2000);
      if (uniqueIds.length === 0) {
        throw new Error("Disa aktarilacak kayit bulunamadi.");
      }

      const leads = await prisma.lead.findMany({
        where: { userId, place: { googleId: { in: uniqueIds } } },
        select: {
          emailUnlocked: true,
          place: {
            select: {
              googleId: true,
              name: true,
              address: true,
              phone: true,
              website: true,
              rating: true,
              userRatingsTotal: true,
              latitude: true,
              longitude: true,
              types: true,
              emails: true,
              emailScores: true,
              phones: true,
              socials: true,
              scrapeStatus: true,
            },
          },
        },
      });

      const shouldIncludeEmails = Boolean(includeEmails);
      const leadByGoogleId = new Map(leads.map((lead) => [lead.place.googleId, lead]));
      const ordered = uniqueIds
        .map((googleId) => leadByGoogleId.get(googleId))
        .filter(Boolean) as typeof leads;

      if (format === "xlsx") {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Arama Sonuclari");

        sheet.columns = [
          { header: "Isletme Adi", key: "name", width: 30 },
          { header: "Adres", key: "address", width: 50 },
          { header: "Telefon", key: "phone", width: 20 },
          { header: "Web Sitesi", key: "website", width: 30 },
          { header: "Mail Durumu", key: "emailStatus", width: 22 },
          { header: "E-postalar", key: "emails", width: 40 },
          { header: "Bulunan Telefonlar", key: "scrapedPhones", width: 30 },
          { header: "Instagram", key: "instagram", width: 30 },
          { header: "Facebook", key: "facebook", width: 30 },
          { header: "LinkedIn", key: "linkedin", width: 30 },
          { header: "Puan", key: "rating", width: 10 },
          { header: "Yorum Sayisi", key: "reviews", width: 15 },
          { header: "Kategori", key: "category", width: 20 },
        ];

        ordered.forEach((lead) => {
          const place = lead.place;
          const finalEmails = shouldIncludeEmails && lead.emailUnlocked ? place.emails || [] : [];
          const finalSocials = (place.socials as Record<string, string | undefined>) || {};

          sheet.addRow({
            name: place.name,
            address: place.address || "-",
            phone: place.phone || "-",
            website: place.website || "-",
            emailStatus: resolveEmailExportStatus(
              lead.emailUnlocked,
              place.emails as string[] | undefined,
              place.scrapeStatus,
              shouldIncludeEmails
            ),
            emails: finalEmails.length > 0 ? finalEmails.join(", ") : "-",
            scrapedPhones: (place.phones || []).join(", ") || "-",
            instagram: finalSocials.instagram || "-",
            facebook: finalSocials.facebook || "-",
            linkedin: finalSocials.linkedin || "-",
            rating: place.rating ?? "-",
            reviews: place.userRatingsTotal ?? 0,
            category: place.types?.[0] || "-",
          });
        });

        const buffer = await workbook.xlsx.writeBuffer();
        await redis.set(`export:${jobId}:result`, Buffer.from(buffer as ArrayBuffer).toString("base64"), "EX", 3600);
        await redis.set(`export:${jobId}:status`, "completed", "EX", 3600);
        console.log(`[ExportWorker] XLSX export completed for job ${jobId}`);
        return;
      }

      if (format === "csv") {
        const header =
          "Isletme Adi,Adres,Telefon,Web Sitesi,Mail Durumu,E-postalar,Bulunan Telefonlar,Instagram,Facebook,LinkedIn,Puan,Yorum Sayisi,Kategori\n";

        const rows = ordered
          .map((lead) => {
            const place = lead.place;
            const finalEmails = shouldIncludeEmails && lead.emailUnlocked ? place.emails || [] : [];
            const finalSocials = (place.socials as Record<string, string | undefined>) || {};
            const emailStatus = resolveEmailExportStatus(
              lead.emailUnlocked,
              place.emails as string[] | undefined,
              place.scrapeStatus,
              shouldIncludeEmails
            );

            const emails = finalEmails.join("; ");
            const phones = (place.phones || []).join("; ");
            const socialInsta = finalSocials.instagram || "";
            const socialFacebook = finalSocials.facebook || "";
            const socialLinkedin = finalSocials.linkedin || "";

            return `"${(place.name || "").replace(/"/g, '""')}","${(place.address || "-").replace(/"/g, '""')}","${(place.phone || "-").replace(/"/g, '""')}","${(place.website || "-").replace(/"/g, '""')}","${emailStatus.replace(/"/g, '""')}","${emails.replace(/"/g, '""')}","${phones.replace(/"/g, '""')}","${socialInsta.replace(/"/g, '""')}","${socialFacebook.replace(/"/g, '""')}","${socialLinkedin.replace(/"/g, '""')}","${place.rating ?? "-"}","${place.userRatingsTotal ?? 0}","${(place.types?.[0] || "-").replace(/"/g, '""')}"`;
          })
          .join("\n");

        await redis.set(`export:${jobId}:result`, `\ufeff${header}${rows}`, "EX", 3600);
        await redis.set(`export:${jobId}:status`, "completed", "EX", 3600);
        console.log(`[ExportWorker] CSV export completed for job ${jobId}`);
        return;
      }

      const payload = ordered.map((lead) => {
        const place = lead.place;
        const finalEmails = shouldIncludeEmails && lead.emailUnlocked ? place.emails || [] : [];

        return {
          place_id: place.googleId,
          name: place.name,
          address: place.address,
          phone: place.phone,
          website: place.website,
          rating: place.rating,
          reviews: place.userRatingsTotal,
          types: place.types,
          location: toExportLocation(place.latitude, place.longitude),
          emailStatus: resolveEmailExportStatus(
            lead.emailUnlocked,
            place.emails as string[] | undefined,
            place.scrapeStatus,
            shouldIncludeEmails
          ),
          emails: finalEmails,
          emailScores: shouldIncludeEmails && lead.emailUnlocked ? place.emailScores || {} : {},
          phones: place.phones || [],
          socials: place.socials || {},
          scrapeStatus: place.scrapeStatus,
        };
      });

      await redis.set(`export:${jobId}:result`, JSON.stringify(payload, null, 2), "EX", 3600);
      await redis.set(`export:${jobId}:status`, "completed", "EX", 3600);
      console.log(`[ExportWorker] JSON export completed for job ${jobId}`);
    } catch (err: any) {
      console.error("Export failed", err);
      await redis.set(`export:${jobId}:status`, "failed", "EX", 3600);
      await redis.set(`export:${jobId}:error`, err.message, "EX", 3600);
    }
  },
  { connection: redisConnection }
);

export default worker;
