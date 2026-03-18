"use server";

import { auth } from "@/auth";
import { getStripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";

type CreditPackId = "pack_1000" | "pack_5000" | "pack_20000";

const CREDIT_PACKS: Record<CreditPackId, { credits: number; priceIdEnv: string }> = {
  pack_1000: { credits: 1000, priceIdEnv: "STRIPE_TOPUP_1000_PRICE_ID" },
  pack_5000: { credits: 5000, priceIdEnv: "STRIPE_TOPUP_5000_PRICE_ID" },
  pack_20000: { credits: 20000, priceIdEnv: "STRIPE_TOPUP_20000_PRICE_ID" },
};

export async function createTopupCheckoutSession(packId: CreditPackId) {
  // Mock mode — skip Stripe entirely (never in production)
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK === "true") {
    const pack = CREDIT_PACKS[packId];
    if (!pack) throw new Error("Geçersiz kredi paketi.");
    return { url: `/checkout/mock?packId=${packId}&credits=${pack.credits}` };
  }

  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    throw new Error("Kredi yüklemek için giriş yapmanız gerekiyor.");
  }

  const userId = session.user.id;
  const userEmail = session.user.email;

  const pack = CREDIT_PACKS[packId];
  if (!pack) throw new Error("Geçersiz kredi paketi.");

  const priceId = (process.env[pack.priceIdEnv] || "").trim();
  if (!priceId || priceId.startsWith("price_dummy")) {
    throw new Error(`${pack.priceIdEnv} eksik veya geçersiz. Stripe Price ID tanımlayın.`);
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("User not found");

  const stripe = getStripe();

  // --- PRICE FLOOR CHECK ---
  // Ensure we don't sell credits below cost + margin target.
  const price = await stripe.prices.retrieve(priceId);
  const unitAmount = (price.unit_amount || 0) / 100; // Cents to USD

  if (unitAmount > 0) {
    // 1. Calculate Net Revenue (approximate)
    // Deduct VAT (20%) and Stripe Fees (~3% + 30c)
    // This is a "safe" estimate for floor calculation.
    const netRevenue = (unitAmount * 0.80) - (unitAmount * 0.03 + 0.30);

    // 2. Calculate Worst-Case Cost
    // Assume user spends ALL credits on the most "expensive" per-credit action: Search.
    // Search Cost: $0.017 (Google)
    // Credits Charged: 15 (Standard) -> Cost per Credit: $0.00113
    const COST_PER_SEARCH = 0.017;
    const CREDITS_PER_SEARCH = 15;
    const COST_PER_CREDIT = COST_PER_SEARCH / CREDITS_PER_SEARCH;

    const maxPotentialCost = pack.credits * COST_PER_CREDIT;

    // 3. Profitability Check
    // We need (NetRevenue - Cost) / NetRevenue >= MARGIN_TARGET (0.70)
    // => NetRevenue - Cost >= NetRevenue * 0.70
    // => NetRevenue * (1 - 0.70) >= Cost
    // => NetRevenue * 0.30 >= Cost
    // Let's use the constant from ECONOMICS
    // Wait, need to import ECONOMICS first!
    // Importing locally to avoid top-level issues if any
    const { ECONOMICS } = await import("@/lib/billing/economics");
    const requiredMargin = ECONOMICS.MARGIN_TARGET || 0.70;
    const allowedCostData = netRevenue * (1 - requiredMargin);

    if (maxPotentialCost > allowedCostData) {
      console.error(`[Price Floor] BLOCKED Top-up ${packId}. NetRev: $${netRevenue.toFixed(3)}, MaxCost: $${maxPotentialCost.toFixed(3)}, AllowedCost: $${allowedCostData.toFixed(3)}`);
      throw new Error("Bu paket güncelleme çalışması nedeniyle geçici olarak pasiftir.");
    }
  }

  const stripeSession = await stripe.checkout.sessions.create({
    customer: user.stripeCustomerId || undefined,
    customer_email: user.stripeCustomerId ? undefined : userEmail,
    line_items: [{ price: priceId, quantity: 1 }],
    mode: "payment",
    success_url: `${process.env.NEXTAUTH_URL}/dashboard/settings?topup=success`,
    cancel_url: `${process.env.NEXTAUTH_URL}/dashboard/settings?topup=canceled`,
    metadata: {
      userId,
      kind: "CREDIT_TOPUP",
      packId,
      credits: String(pack.credits),
    },
  });

  return { url: stripeSession.url };
}
