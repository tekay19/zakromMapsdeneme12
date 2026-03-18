"use server";

import { getStripe } from "@/lib/stripe";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PLANS, SubscriptionTier } from "@/lib/plans";
import { ECONOMICS } from "@/lib/billing/economics";

const PRICE_CONFIG: Record<SubscriptionTier, { envName: string; value: string }> = {
    FREE: { envName: "", value: "" },
    STARTER: { envName: "STRIPE_STARTER_PRICE_ID", value: (process.env.STRIPE_STARTER_PRICE_ID || "").trim() },
    PRO: { envName: "STRIPE_PRO_PRICE_ID", value: (process.env.STRIPE_PRO_PRICE_ID || "").trim() },
    BUSINESS: { envName: "STRIPE_BUSINESS_PRICE_ID", value: (process.env.STRIPE_BUSINESS_PRICE_ID || "").trim() },
};

export async function createCheckoutSession(tier: SubscriptionTier) {
    // Mock mode — skip Stripe entirely (never in production)
    if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK === "true") {
        return { url: `/checkout/mock?tier=${tier}` };
    }

    const session = await auth();
    if (!session?.user?.id || !session.user.email) {
        throw new Error("Ödeme başlatmak için giriş yapmanız gerekiyor.");
    }
    const userId = session.user.id;
    const userEmail = session.user.email;

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new Error("User not found");

    const stripe = getStripe();

    const baseUrl = (process.env.NEXTAUTH_URL || "").trim();
    if (!baseUrl) {
        throw new Error("NEXTAUTH_URL eksik. Ödeme yönlendirmesi için zorunludur.");
    }

    if (user.stripeSubscriptionId) {
        if (!user.stripeCustomerId) {
            throw new Error("Abonelik kaydı eksik. Lütfen destek ile iletişime geçin.");
        }
        const portal = await stripe.billingPortal.sessions.create({
            customer: user.stripeCustomerId,
            return_url: `${baseUrl}/dashboard/settings`,
        });
        return { url: portal.url };
    }

    if (tier === "FREE") {
        throw new Error("FREE planı için ödeme oturumu oluşturulamaz.");
    }

    const config = PRICE_CONFIG[tier];
    const priceId = config?.value || "";
    if (!config || !priceId || priceId.startsWith("price_dummy")) {
        const envHint = config?.envName || "STRIPE_<PLAN>_PRICE_ID";
        throw new Error(`${envHint} eksik veya geçersiz. Stripe Price ID tanımlayın.`);
    }

    // --- PRICE FLOOR CHECK (subscription) ---
    // Topup paketlerindeki kârlılık kontrolünü aboneliklere de uygula.
    const price = await stripe.prices.retrieve(priceId);
    const unitAmount = (price.unit_amount || 0) / 100;
    if (unitAmount > 0) {
        const plan = PLANS[tier];
        const netRevenue = (unitAmount * 0.80) - (unitAmount * 0.03 + 0.30);
        const COST_PER_SEARCH = 0.017;
        const CREDITS_PER_SEARCH = 15;
        const COST_PER_CREDIT = COST_PER_SEARCH / CREDITS_PER_SEARCH;
        const maxPotentialCost = plan.credits * COST_PER_CREDIT;
        const requiredMargin = ECONOMICS.MARGIN_TARGET;
        const allowedCost = netRevenue * (1 - requiredMargin);

        if (maxPotentialCost > allowedCost) {
            console.error(
                `[Price Floor] BLOCKED subscription ${tier}. NetRev: $${netRevenue.toFixed(3)}, MaxCost: $${maxPotentialCost.toFixed(3)}, AllowedCost: $${allowedCost.toFixed(3)}`
            );
            throw new Error("Bu plan güncelleme çalışması nedeniyle geçici olarak pasiftir.");
        }
    }

    const stripeSession = await stripe.checkout.sessions.create({
        customer: user.stripeCustomerId || undefined,
        customer_email: user.stripeCustomerId ? undefined : userEmail,
        line_items: [{ price: priceId, quantity: 1 }],
        mode: "subscription",
        success_url: `${baseUrl}/dashboard/settings?success=true`,
        cancel_url: `${baseUrl}/dashboard/settings?canceled=true`,
        metadata: { userId, tier },
    });

    return { url: stripeSession.url };
}
