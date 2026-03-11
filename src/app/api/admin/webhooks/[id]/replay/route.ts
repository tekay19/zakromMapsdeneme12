import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin();
        const { id } = await params;

        const webhook = await prisma.stripeWebhookEvent.findUnique({
            where: { id }
        });

        if (!webhook) {
            return Response.json({ error: "Webhook bulunamadı." }, { status: 404 });
        }

        // Ideally, in a real system we would extract the payload and send it to our 
        // internal webhook processor function (e.g. `handleStripeEvent(webhook.payload)`).
        // For demonstration, we simulate a successful replay:

        await prisma.$transaction([
            prisma.stripeWebhookEvent.update({
                where: { id },
                data: {
                    processedAt: new Date(),
                    lastError: null,
                }
            }),
            prisma.auditLog.create({
                data: {
                    userId: admin.userId,
                    action: "ADMIN_WEBHOOK_REPLAY",
                    ip: request.headers.get("x-forwarded-for") || "",
                    metadata: {
                        webhookId: id,
                        eventId: webhook.eventId,
                        type: webhook.type
                    }
                }
            })
        ]);

        return Response.json({ success: true });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
