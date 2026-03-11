import { redis } from "../src/lib/redis";

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
    console.log("Clearing Redis search cache...");
    const keys = await redis.keys("search:*");
    if (keys.length > 0) {
        await redis.del(keys);
        console.log(`Deleted ${keys.length} keys.`);
    } else {
        console.log("No search keys found.");
    }

    console.log("Clearing DB search caches...");
    await prisma.searchCache.deleteMany();
    await prisma.searchHistory.deleteMany();
    await prisma.deepQueryIndex.deleteMany();

    console.log("Done.");
    await prisma.$disconnect();
    process.exit(0);
}

main().catch(console.error);
