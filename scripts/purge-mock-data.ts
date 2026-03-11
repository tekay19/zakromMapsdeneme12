import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
    // 1. Count mock places
    const mockPlaces = await prisma.place.count({
        where: { googleId: { startsWith: "mock_" } },
    });
    console.log(`Mock places found: ${mockPlaces}`);

    // 2. Delete leads referencing mock places
    if (mockPlaces > 0) {
        const mockPlaceRecords = await prisma.place.findMany({
            where: { googleId: { startsWith: "mock_" } },
            select: { id: true },
        });
        const mockPlaceIds = mockPlaceRecords.map((p) => p.id);

        const deletedLeads = await prisma.lead.deleteMany({
            where: { placeId: { in: mockPlaceIds } },
        });
        console.log(`Deleted ${deletedLeads.count} leads referencing mock places.`);

        // 3. Delete mock places
        const deletedPlaces = await prisma.place.deleteMany({
            where: { googleId: { startsWith: "mock_" } },
        });
        console.log(`Deleted ${deletedPlaces.count} mock places.`);
    }

    // 4. Clear search caches that may reference mock data
    const deletedCache = await prisma.searchCache.deleteMany();
    console.log(`Cleared ${deletedCache.count} search cache entries.`);

    const deletedHistory = await prisma.searchHistory.deleteMany();
    console.log(`Cleared ${deletedHistory.count} search history entries.`);

    const deletedDeep = await prisma.deepQueryIndex.deleteMany();
    console.log(`Cleared ${deletedDeep.count} deep query index entries.`);

    console.log("All mock data purged successfully!");
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
