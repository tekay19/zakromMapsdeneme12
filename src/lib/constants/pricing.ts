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
        description: "Urunu test etmek ve ilk akisi gormek icin.",
        features: [
            "50 Kredi / Ay",
            "~2 Arama",
            "Temel sonuclar",
            "CSV export onizlemesi",
            "Topluluk destegi",
        ],
        highlight: false,
    },
    {
        id: "STARTER",
        name: "Starter",
        price: 39,
        credits: 500,
        description: "Kucuk ekipler ve ilk outbound akislari icin.",
        features: [
            "500 Kredi / Ay",
            "~20 Arama",
            "CSV / Excel / JSON Export",
            "30 Gun Arama Gecmisi",
            "Email Destegi",
        ],
        highlight: false,
    },
    {
        id: "PRO",
        name: "Growth",
        price: 129,
        credits: 2500,
        description: "Buyuyen ekipler ve ajans operasyonlari icin.",
        features: [
            "2,500 Kredi / Ay",
            "~100 Arama",
            "Tum export formatlari",
            "Email Bulma ve Dogrulama",
            "Harita Export (PNG/PDF)",
            "Oncelikli Destek",
        ],
        highlight: true,
    },
    {
        id: "BUSINESS",
        name: "Business",
        price: 349,
        credits: 7500,
        description: "Yuksek hacim, otomasyon ve API ihtiyaci icin.",
        features: [
            "7,500 Kredi / Ay",
            "~300 Arama",
            "Tum export formatlari",
            "Tam API Erisimi",
            "Ozel Hesap Yoneticisi",
            "Toplu Islem Destegi",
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
    return "Yalnizca daha once acilmis ve hali hazirda bulunan mailler export dosyasina eklenir.";
}
