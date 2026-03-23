const STANDARD_SEARCH_COST = 25;
const STANDARD_PAGE_LOAD_COST = 25;
const STANDARD_EMAIL_UNLOCK_COST = 15;
const STANDARD_EXPORT_COST = 10;
const STANDARD_EXPORT_ROW_COST = STANDARD_EXPORT_COST;
const STANDARD_EXPORT_PNG_COST = STANDARD_EXPORT_COST;
const STANDARD_EXPORT_PDF_COST = STANDARD_EXPORT_COST;

export const SUBSCRIPTION_PLANS = [
    {
        id: "FREE",
        name: "Free",
        price: 0,
        credits: 50,
        description: "For testing the product and exploring the first workflow.",
        features: [
            "50 credits / month",
            "~2 searches",
            "Core results",
            "CSV export preview",
            "Community support",
        ],
        highlight: false,
    },
    {
        id: "STARTER",
        name: "Starter",
        price: 39,
        credits: 500,
        description: "For small teams and first outbound workflows.",
        features: [
            "500 credits / month",
            "~20 searches",
            "CSV / Excel / JSON export",
            "30-day search history",
            "Email support",
        ],
        highlight: false,
    },
    {
        id: "PRO",
        name: "Growth",
        price: 129,
        credits: 2500,
        description: "For growing teams and agency operations.",
        features: [
            "2,500 credits / month",
            "~100 searches",
            "All export formats",
            "Email discovery and verification",
            "Map export (PNG/PDF)",
            "Priority support",
        ],
        highlight: true,
    },
    {
        id: "BUSINESS",
        name: "Business",
        price: 349,
        credits: 7500,
        description: "For high volume usage, automation, and API needs.",
        features: [
            "7,500 credits / month",
            "~300 searches",
            "All export formats",
            "Full API access",
            "Dedicated account manager",
            "Bulk workflow support",
        ],
        highlight: false,
    },
] as const;

export const CREDIT_COSTS = {
    SEARCH: STANDARD_SEARCH_COST,
    DEEP_PAGE_LOAD: STANDARD_PAGE_LOAD_COST,
    PAGINATION: STANDARD_PAGE_LOAD_COST,
    RECURSIVE_SPLIT: STANDARD_PAGE_LOAD_COST,
    CACHE_HIT: STANDARD_SEARCH_COST,
    UNLOCK_CONTACT: STANDARD_EMAIL_UNLOCK_COST,
    EXPORT_ROW: STANDARD_EXPORT_ROW_COST,
    EXPORT_PDF: STANDARD_EXPORT_PDF_COST,
    EXPORT_PNG: STANDARD_EXPORT_PNG_COST,
} as const;

export type CreditCostKey = keyof typeof CREDIT_COSTS;

export function getCreditCost(key: CreditCostKey): number {
    return Number(CREDIT_COSTS[key]);
}

export function getSearchCreditCost(): number {
    return getCreditCost("SEARCH");
}

export function getSearchPageCreditCost(): number {
    return getCreditCost("PAGINATION");
}

export function getCacheHitCreditCost(): number {
    return getCreditCost("CACHE_HIT");
}

export function getUnlockContactCreditCost(count: number = 1): number {
    return Math.max(0, Math.floor(count)) * getCreditCost("UNLOCK_CONTACT");
}

export function getStructuredExportCreditCost(rowCount: number): number {
    return Math.max(0, Math.floor(rowCount)) > 0 ? getCreditCost("EXPORT_ROW") : 0;
}

export function getVisualExportCreditCost(format: "png" | "pdf"): number {
    return format === "png" ? getCreditCost("EXPORT_PNG") : getCreditCost("EXPORT_PDF");
}

export function getStandardExportCreditCost(): number {
    return STANDARD_EXPORT_COST;
}

export function getExportEmailPolicyText(): string {
    return "Only emails that were already unlocked and are currently available are added to the export file.";
}
