import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

async function debugUser() {
    console.log("Searching for admin user...");
    const admin = await prisma.user.findUnique({
        where: { email: "tekaysemih5@gmail.com" }
    });
    console.log("Admin User:", JSON.stringify(admin, null, 2));
}

debugUser().catch(console.error).finally(() => prisma.$disconnect());
