import { CREDIT_COSTS, CREDIT_COSTS_BY_TIER } from "@/lib/constants/pricing";
import type { SubscriptionTier } from "@/lib/plans";

const BASELINE_GRID_SIZE: Record<SubscriptionTier, number> = {
  FREE: 2,
  STARTER: 3,
  PRO: 3,
  BUSINESS: 4,
};

const BASELINE_MAX_PAGES_PER_GRID: Record<SubscriptionTier, number> = {
  FREE: 1,
  STARTER: 2,
  PRO: 3,
  BUSINESS: 3,
};

const BASELINE_MAX_DEPTH: Record<SubscriptionTier, number> = {
  FREE: 0,
  STARTER: 0,
  PRO: 1,
  BUSINESS: 2,
};

const BASELINE_API_BUDGET: Record<SubscriptionTier, number> = {
  FREE: 8,
  STARTER: 10,
  PRO: 12,
  BUSINESS: 13,
};

const DEFAULT_GRID_SIZE: Record<SubscriptionTier, number> = {
  FREE: 2,
  STARTER: 3,
  PRO: 4,
  BUSINESS: 5,
};

const DEFAULT_MAX_PAGES_PER_GRID: Record<SubscriptionTier, number> = {
  FREE: 1,
  STARTER: 2,
  PRO: 2,
  BUSINESS: 2,
};

const DEFAULT_MAX_DEPTH: Record<SubscriptionTier, number> = {
  FREE: 0,
  STARTER: 1,
  PRO: 2,
  BUSINESS: 4,
};

const DEFAULT_API_BUDGET: Record<SubscriptionTier, number> = {
  FREE: 8,
  STARTER: 18,
  PRO: 40,
  BUSINESS: 60,
};

const DEFAULT_PREFILL_PAGES: Record<SubscriptionTier, number> = {
  FREE: 1,
  STARTER: 4,
  PRO: 8,
  BUSINESS: 12,
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function toFiniteNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Math.floor(toFiniteNumber(value, fallback));
  if (parsed <= 0) return Math.max(1, Math.floor(fallback));
  return parsed;
}

function toNonNegativeInt(value: unknown, fallback: number): number {
  const parsed = Math.floor(toFiniteNumber(value, fallback));
  if (parsed < 0) return Math.max(0, Math.floor(fallback));
  return parsed;
}

function readTierOverride(
  tier: SubscriptionTier,
  keyPrefix: string,
  fallback: number,
  legacyBusinessKey?: string
) {
  const direct = process.env[`${keyPrefix}_${tier}`];
  if (direct !== undefined) return toPositiveInt(direct, fallback);
  if (tier === "BUSINESS" && legacyBusinessKey) {
    const legacy = process.env[legacyBusinessKey];
    if (legacy !== undefined) return toPositiveInt(legacy, fallback);
  }
  return fallback;
}

export type DeepDiscoveryProfile = {
  gridSize: number;
  maxPagesPerGrid: number;
  maxDepth: number;
  recursiveGridSize: number;
  apiBudget: number;
  prefillPages: number;
  prefillMaxResults: number;
  maxApiCalls: number;
};

export type DeepSearchCreditQuote = {
  requiredCredits: number;
  baseCredits: number;
  complexityCredits: number;
  budgetCredits: number;
  complexityScore: number;
  baselineComplexityScore: number;
};

function toRatio(value: unknown, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return clamp(parsed, 0, 1);
}

export function resolveDeepDiscoveryProfile(tier: SubscriptionTier): DeepDiscoveryProfile {
  const gridCap = toPositiveInt(process.env.DEEP_SEARCH_GRID_SIZE_CAP, 8);
  const pagesCap = toPositiveInt(process.env.DEEP_SEARCH_MAX_PAGES_PER_GRID_CAP, 6);
  const depthCap = toPositiveInt(process.env.DEEP_SEARCH_MAX_DEPTH_CAP, 4);
  const prefillPagesCap = toPositiveInt(process.env.DEEP_SEARCH_PREFILL_PAGES_CAP, 12);
  const apiBudgetCap = toPositiveInt(process.env.DEEP_SEARCH_API_BUDGET_CAP, 120);

  const gridSizeRaw = readTierOverride(
    tier,
    "DEEP_SEARCH_GRID_SIZE",
    DEFAULT_GRID_SIZE[tier],
    "DEEP_SEARCH_BUSINESS_GRID_SIZE"
  );
  const maxPagesRaw = readTierOverride(
    tier,
    "DEEP_SEARCH_MAX_PAGES_PER_GRID",
    DEFAULT_MAX_PAGES_PER_GRID[tier],
    "DEEP_SEARCH_BUSINESS_MAX_PAGES_PER_GRID"
  );
  const maxDepthRaw = readTierOverride(tier, "DEEP_SEARCH_MAX_DEPTH", DEFAULT_MAX_DEPTH[tier]);
  const apiBudgetRaw = readTierOverride(tier, "DEEP_SEARCH_API_BUDGET", DEFAULT_API_BUDGET[tier]);
  const prefillPagesRaw = readTierOverride(
    tier,
    "DEEP_SEARCH_PREFILL_PAGES",
    DEFAULT_PREFILL_PAGES[tier]
  );

  const gridSize = clamp(gridSizeRaw, 1, gridCap);
  const maxPagesPerGrid = clamp(maxPagesRaw, 1, pagesCap);
  const maxDepth = clamp(maxDepthRaw, 0, depthCap);
  const apiBudget = clamp(apiBudgetRaw, 1, apiBudgetCap);
  const prefillPages = clamp(prefillPagesRaw, 1, prefillPagesCap);

  const recursiveGridDefault = toPositiveInt(process.env.DEEP_SEARCH_RECURSIVE_GRID_SIZE, 3);
  const recursiveGridSize = clamp(recursiveGridDefault, 2, Math.max(2, gridCap));

  const prefillMaxResultsRaw = toPositiveInt(process.env.DEEP_SEARCH_PREFILL_MAX_RESULTS, 600);
  const prefillMaxResults = clamp(prefillMaxResultsRaw, 20, 5000);

  const configuredMaxApiCalls = toNonNegativeInt(process.env.MAX_API_CALLS_PER_SEARCH, 0);
  const computedMaxApiCalls = gridSize * gridSize * maxPagesPerGrid * (maxDepth + 1);
  const maxApiCalls =
    configuredMaxApiCalls > 0 ? configuredMaxApiCalls : Math.max(1, computedMaxApiCalls);

  return {
    gridSize,
    maxPagesPerGrid,
    maxDepth,
    recursiveGridSize,
    apiBudget,
    prefillPages,
    prefillMaxResults,
    maxApiCalls,
  };
}

export function estimateDeepSearchCredits(args: {
  tier: SubscriptionTier;
  profile: Pick<DeepDiscoveryProfile, "gridSize" | "maxPagesPerGrid" | "maxDepth" | "apiBudget">;
}): DeepSearchCreditQuote {
  const baseCredits =
    Number((CREDIT_COSTS_BY_TIER as any)?.SEARCH?.[args.tier]) ||
    Number(CREDIT_COSTS.SEARCH) ||
    1;

  const complexityScore =
    args.profile.gridSize *
    args.profile.gridSize *
    Math.max(1, args.profile.maxPagesPerGrid) *
    (Math.max(0, args.profile.maxDepth) + 1);

  const baselineComplexityScore =
    BASELINE_GRID_SIZE[args.tier] *
    BASELINE_GRID_SIZE[args.tier] *
    BASELINE_MAX_PAGES_PER_GRID[args.tier] *
    (BASELINE_MAX_DEPTH[args.tier] + 1);

  const complexityDelta = Math.max(0, complexityScore - baselineComplexityScore);
  const budgetDelta = Math.max(0, Math.floor(args.profile.apiBudget) - BASELINE_API_BUDGET[args.tier]);

  const complexityStep = toPositiveInt(process.env.DEEP_SEARCH_COMPLEXITY_CREDIT_STEP, 70);
  const budgetStep = toPositiveInt(process.env.DEEP_SEARCH_BUDGET_CREDIT_STEP, 8);
  const maxCreditsCap = toPositiveInt(process.env.DEEP_SEARCH_CREDITS_CAP, 120);

  const complexityCredits = complexityDelta > 0 ? Math.ceil(complexityDelta / complexityStep) : 0;
  const budgetCredits = budgetDelta > 0 ? Math.ceil(budgetDelta / budgetStep) : 0;

  const requiredCredits = clamp(
    Math.floor(baseCredits + complexityCredits + budgetCredits),
    Math.max(1, Math.floor(baseCredits)),
    maxCreditsCap
  );

  return {
    requiredCredits,
    baseCredits: Math.floor(baseCredits),
    complexityCredits,
    budgetCredits,
    complexityScore,
    baselineComplexityScore,
  };
}

export function estimateDeepSearchUsageCharge(args: {
  plannedCredits: number;
  apiCallsUsed: number;
  resultCount: number;
  pageSize: number;
}) {
  const planned = Math.max(0, Math.floor(args.plannedCredits));
  if (planned <= 0) return 0;

  const minCredits = clamp(
    toPositiveInt(process.env.DEEP_SEARCH_USAGE_MIN_CREDITS, 1),
    1,
    planned
  );
  const apiCallsPerCredit = toPositiveInt(process.env.DEEP_SEARCH_API_CALLS_PER_CREDIT, 2);
  const usageMinRatio = toRatio(process.env.DEEP_SEARCH_USAGE_MIN_RATIO, 0.55);
  const lowYieldMinRatio = toRatio(process.env.DEEP_SEARCH_LOW_YIELD_MIN_RATIO, 0.35);
  const lowYieldDiscountRatio = toRatio(process.env.DEEP_SEARCH_LOW_YIELD_DISCOUNT_RATIO, 0.2);
  const lowYieldThreshold = Math.max(
    1,
    toPositiveInt(process.env.DEEP_SEARCH_LOW_YIELD_THRESHOLD, Math.max(10, Math.floor(args.pageSize / 2)))
  );

  const usageFloor = clamp(Math.ceil(planned * usageMinRatio), minCredits, planned);
  const lowYieldFloor = clamp(Math.ceil(planned * lowYieldMinRatio), minCredits, planned);

  const usageBased = args.apiCallsUsed > 0 ? Math.ceil(args.apiCallsUsed / apiCallsPerCredit) : minCredits;
  let charge = clamp(usageBased, usageFloor, planned);

  if (args.resultCount <= lowYieldThreshold) {
    const discounted = Math.floor(charge * (1 - lowYieldDiscountRatio));
    charge = clamp(discounted, lowYieldFloor, planned);
  }

  return clamp(charge, minCredits, planned);
}
