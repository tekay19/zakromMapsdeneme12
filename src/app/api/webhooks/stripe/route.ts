import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";

import { getStripe } from "@/lib/stripe";
import { getRequestMeta } from "@/lib/auth/request-meta";
import {
  finalizeStripeWebhookFailure,
  finalizeStripeWebhookSuccess,
  persistIncomingStripeWebhookEvent,
  processStripeEvent,
} from "@/lib/billing/stripe-webhooks";

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const body = await req.text();
  const signature = req.headers.get("stripe-signature") as string;

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (error: any) {
    return new NextResponse(`Webhook Error: ${error.message}`, { status: 400 });
  }

  try {
    const persisted = await persistIncomingStripeWebhookEvent(event);
    if (persisted.duplicate) {
      return new NextResponse(null, { status: 200 });
    }
  } catch {
    return new NextResponse("Webhook persistence error", { status: 500 });
  }

  try {
    const requestMeta = await getRequestMeta(req);
    await processStripeEvent(event, { requestId: requestMeta.requestId });
    await finalizeStripeWebhookSuccess(event.id);
    return new NextResponse(null, { status: 200 });
  } catch (error) {
    await finalizeStripeWebhookFailure(event.id, error).catch(() => {});
    return new NextResponse("Webhook handler error", { status: 500 });
  }
}
