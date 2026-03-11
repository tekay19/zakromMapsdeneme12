/// <reference types="node" />
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
    const emailsText = process.env.SUPER_ADMIN_EMAILS || "";
    const emails = emailsText
        .split(",")
        .map(e => e.trim().toLowerCase())
        .filter(Boolean)

    if (emails.length === 0) {
        console.log("No SUPER_ADMIN_EMAILS found in environment.")
        return
    }

    for (const email of emails) {
        const user = await prisma.user.findUnique({ where: { email } })
        if (user) {
            if (user.role !== "SUPER_ADMIN") {
                await prisma.user.update({
                    where: { email },
                    data: { role: "SUPER_ADMIN" }
                })
                console.log(`[OK] Promoted ${email} to SUPER_ADMIN.`)
            } else {
                console.log(`[SKIP] User ${email} is already SUPER_ADMIN.`)
            }
        } else {
            console.log(`[WARN] User ${email} not found in database. Please create them via the web UI first.`)
        }
    }
}

main()
    .catch(e => {
        console.error("Failed to seed admin:", e)
        process.exit(1)
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
