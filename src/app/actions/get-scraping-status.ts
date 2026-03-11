"use server";

import { auth } from "@/auth";
import { withTenantTransaction } from "@/lib/db/tenant-context";

export async function getScrapingStatus() {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
        throw new Error("Oturum açmanız gerekiyor.");
    }

    const leads = await withTenantTransaction(userId, async (tx) =>
        tx.lead.findMany({
            where: { userId },
            include: {
                place: {
                    select: {
                        name: true,
                        googleId: true,
                        scrapeStatus: true,
                        emails: true,
                        updatedAt: true,
                    },
                },
            },
            orderBy: { updatedAt: "desc" },
            take: 20,
        })
    );

    return leads.map(l => ({
        id: l.id,
        name: l.place.name,
        googleId: l.place.googleId,
        status: l.place.scrapeStatus,
        emailCount: l.place.emails.length,
        updatedAt: l.place.updatedAt,
    }));
}
