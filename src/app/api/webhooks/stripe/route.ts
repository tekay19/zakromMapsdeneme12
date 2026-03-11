import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from "@/lib/stripe";
import { prisma } from '@/lib/prisma';
import Stripe from 'stripe';
import { PLANS, SubscriptionTier, resolveSubscriptionTier } from '@/lib/plans';

function tierFromPriceId(priceId?: string | null): SubscriptionTier | null {
    if (!priceId) return null;
    if (process.env.STRIPE_STARTER_PRICE_ID && priceId === process.env.STRIPE_STARTER_PRICE_ID) return "STARTER";
    if (process.env.STRIPE_PRO_PRICE_ID && priceId === process.env.STRIPE_PRO_PRICE_ID) return "PRO";
    if (process.env.STRIPE_BUSINESS_PRICE_ID && priceId === process.env.STRIPE_BUSINESS_PRICE_ID) return "BUSINESS";
    return null;
}

function isPrismaUniqueViolation(error: unknown): boolean {
    return (error as any)?.code === "P2002";
}

async function processCheckoutCompleted(event: Stripe.Event, stripe: Stripe) {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.userId;
    if (!userId) return;

    if (session.mode === "subscription") {
        const subId = typeof session.subscription === "string" ? session.subscription : null;
        if (!subId) return;

        const sub = await stripe.subscriptions.retrieve(subId) as any;
        const priceId = sub?.items?.data?.[0]?.price?.id as string | undefined;
        const tierFromMeta = session.metadata?.tier as SubscriptionTier | undefined;
        const resolvedTier = tierFromMeta || tierFromPriceId(priceId) || "FREE";

        await prisma.user.update({
            where: { id: userId },
            data: {
                subscriptionTier: resolvedTier,
                stripeSubscriptionId: sub.id,
                stripeCustomerId: sub.customer as string,
                stripePriceId: priceId || null,
                stripeCurrentPeriodEnd: new Date(sub.current_period_end * 1000),
                credits: PLANS[resolvedTier]?.credits ?? PLANS.FREE.credits,
            },
        });
        return;
    }

    if (session.mode !== "payment") return;

    const kind = session.metadata?.kind;
    if (kind !== "CREDIT_TOPUP") return;

    const credits = Number(session.metadata?.credits || 0);
    if (!Number.isFinite(credits) || credits <= 0) return;

    const alreadyApplied = await prisma.creditTransaction.findFirst({
        where: {
            userId,
            type: "PURCHASE",
            metadata: {
                path: ["stripeSessionId"],
                equals: session.id,
            },
        },
        select: { id: true },
    });
    if (alreadyApplied) return;

    await prisma.$transaction(async (tx: any) => {
        await tx.user.update({
            where: { id: userId },
            data: {
                credits: { increment: credits },
                stripeCustomerId: session.customer ? String(session.customer) : undefined,
            },
        });

        await tx.creditTransaction.create({
            data: {
                userId,
                amount: credits,
                type: "PURCHASE",
                description: `Kredi yükleme (+${credits})`,
                metadata: {
                    kind,
                    credits,
                    packId: session.metadata?.packId || null,
                    stripeSessionId: session.id,
                    stripeCustomerId: session.customer ? String(session.customer) : null,
                },
            },
        });
    });
}

async function processInvoicePaymentSucceeded(event: Stripe.Event, stripe: Stripe) {
    const invoice = event.data.object as any;
    const invoiceId = invoice?.id as string | undefined;
    const subId = invoice?.subscription as string | undefined;
    if (!invoiceId || !subId) return;

    const sub = await stripe.subscriptions.retrieve(subId) as any;
    const user = await prisma.user.findFirst({
        where: { stripeSubscriptionId: sub.id },
        select: { id: true, subscriptionTier: true },
    });
    if (!user) return;

    const tier = resolveSubscriptionTier(user.subscriptionTier);
    const plan = PLANS[tier] || PLANS.FREE;
    const refill = plan.credits;

    const alreadyApplied = await prisma.creditTransaction.findFirst({
        where: {
            userId: user.id,
            type: "SUBSCRIPTION_RENEWAL",
            metadata: {
                path: ["stripeInvoiceId"],
                equals: invoiceId,
            },
        },
        select: { id: true },
    });
    if (alreadyApplied) return;

    await prisma.$transaction(async (tx: any) => {
        await tx.user.update({
            where: { id: user.id },
            data: {
                stripeCurrentPeriodEnd: new Date(sub.current_period_end * 1000),
                credits: refill,
            },
        });

        await tx.creditTransaction.create({
            data: {
                userId: user.id,
                amount: refill,
                type: "SUBSCRIPTION_RENEWAL",
                description: `Aylık kredi yüklemesi (+${refill})`,
                metadata: {
                    stripeInvoiceId: invoiceId,
                    stripeSubscriptionId: sub.id,
                    tier,
                    refill,
                },
            },
        });
    });
}

async function processSubscriptionUpdated(event: Stripe.Event) {
    const sub = event.data.object as any;
    const subId = sub?.id as string | undefined;
    if (!subId) return;

    const priceId = sub?.items?.data?.[0]?.price?.id as string | undefined;
    const nextTier = tierFromPriceId(priceId);

    await prisma.user.updateMany({
        where: { stripeSubscriptionId: subId },
        data: {
            stripeCurrentPeriodEnd: new Date(sub.current_period_end * 1000),
            stripePriceId: priceId || null,
            ...(nextTier ? { subscriptionTier: nextTier } : {}),
        },
    });
}

async function processSubscriptionDeleted(event: Stripe.Event) {
    const sub = event.data.object as any;
    const subId = sub?.id as string | undefined;
    if (!subId) return;

    await prisma.user.updateMany({
        where: { stripeSubscriptionId: subId },
        data: {
            subscriptionTier: 'FREE',
            stripeSubscriptionId: null,
            stripePriceId: null,
            stripeCurrentPeriodEnd: null,
        },
    });
}

async function processStripeEvent(event: Stripe.Event, stripe: Stripe) {
    switch (event.type) {
        case 'checkout.session.completed':
            await processCheckoutCompleted(event, stripe);
            return;
        case 'invoice.payment_succeeded':
            await processInvoicePaymentSucceeded(event, stripe);
            return;
        case 'customer.subscription.updated':
            await processSubscriptionUpdated(event);
            return;
        case 'customer.subscription.deleted':
            await processSubscriptionDeleted(event);
            return;
        default:
            return;
    }
}

export async function POST(req: NextRequest) {
    const stripe = getStripe();
    const body = await req.text();
    const signature = req.headers.get('stripe-signature') as string;

    let event: Stripe.Event;

    try {
        event = stripe.webhooks.constructEvent(
            body,
            signature,
            process.env.STRIPE_WEBHOOK_SECRET!
        );
    } catch (err: any) {
        return new NextResponse(`Webhook Error: ${err.message}`, { status: 400 });
    }

    try {
        await (prisma as any).stripeWebhookEvent.create({
            data: {
                eventId: event.id,
                type: event.type,
                livemode: Boolean(event.livemode),
                payload: event as any,
            },
        });
    } catch (error) {
        if (isPrismaUniqueViolation(error)) {
            return new NextResponse(null, { status: 200 });
        }
        return new NextResponse('Webhook persistence error', { status: 500 });
    }

    try {
        await processStripeEvent(event, stripe);
        await (prisma as any).stripeWebhookEvent.update({
            where: { eventId: event.id },
            data: {
                processedAt: new Date(),
                lastError: null,
            },
        });
        return new NextResponse(null, { status: 200 });
    } catch (error: any) {
        const message = String(error?.message || 'Webhook processing failed').slice(0, 1000);
        try {
            await (prisma as any).stripeWebhookEvent.updateMany({
                where: { eventId: event.id },
                data: { lastError: message },
            });
        } catch {
            // best effort error write
        }

        return new NextResponse('Webhook handler error', { status: 500 });
    }
}
