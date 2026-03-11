export const ECONOMICS = {
  // Global Profitability Targets
  MARGIN_TARGET: 0.70, // Target %70 margin
  GOAL_MONTHLY_RECURRING_REVENUE: 10000,

  // Guardrail Thresholds (Spend / Plan Limit)
  WARN_AT: 0.80,        // Warn user at %80 usage
  CACHE_ONLY_AT: 0.90,  // Stop new google searches at %90 usage (only cache hits allowed)
  BLOCK_AT: 1.00,       // Hard block at %100 usage
} as const;

export type GuardrailState = "NORMAL" | "WARNING" | "CACHE_ONLY" | "BLOCKED";

/**
 * Calculates the current guardrail state based on usage ratio.
 */
export function getGuardrailState(spend: number, limit: number): GuardrailState {
  if (limit <= 0) return "NORMAL"; // No limit or infinite

  const ratio = spend / limit;

  if (ratio >= ECONOMICS.BLOCK_AT) return "BLOCKED";
  if (ratio >= ECONOMICS.CACHE_ONLY_AT) return "CACHE_ONLY";
  if (ratio >= ECONOMICS.WARN_AT) return "WARNING";

  return "NORMAL";
}

/**
 * Calculates the effective monthly Google API spend ceiling for a given plan price,
 * ensuring the target margin is met.
 * 
 * Formula: Plan Price * (1 - Margin Target) = Max Allowed Spend
 */
export function calculatePlanSpendCeiling(planPriceUsd: number): number {
  if (planPriceUsd <= 0) return 0.50; // Free tier: 50 kredi ≈ 3-4 arama ≈ $0.07 maliyet, $0.50 yeterli tampon
  return Number((planPriceUsd * (1 - ECONOMICS.MARGIN_TARGET)).toFixed(2));
}
