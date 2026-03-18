import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { replayStoredStripeWebhookEvent } from "@/lib/billing/stripe-webhooks";
import { getRequestMeta } from "@/lib/auth/request-meta";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin("replay_billing_webhooks");
    const { id } = await params;
    const body = await readOptionalAdminJsonBody(request);

    await requireAdminStepUp({
      adminUserId: admin.userId,
      action: "webhook_replay",
      payload: extractAdminStepUpPayload(body),
      request,
    });

    const webhook = await prisma.stripeWebhookEvent.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!webhook) {
      return Response.json({ error: "Webhook bulunamadi." }, { status: 404 });
    }

    const requestMeta = await getRequestMeta(request);
    const replay = await replayStoredStripeWebhookEvent({
      webhookEventId: id,
      actorUserId: admin.userId,
      actorRole: admin.role,
      requestId: requestMeta.requestId,
    });

    return Response.json({ success: true, replay });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
