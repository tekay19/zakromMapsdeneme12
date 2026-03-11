
export const SUBSCRIPTION_PLANS = [
    {
        id: "FREE",
        name: "Ücretsiz",
        price: 0,
        credits: 50,
        description: "Ürünü keşfedin - ücretsiz başlayın.",
        features: [
            "50 Kredi / Ay",
            "~5 Arama",
            "Temel Sonuçlar",
            "Topluluk Desteği",
        ],
        highlight: false,
    },
    {
        id: "STARTER",
        name: "Starter",
        price: 39,
        credits: 500,
        description: "Girişimciler ve küçük projeler için.",
        features: [
            "500 Kredi / Ay",
            "~50 Arama",
            "Sınırsız CSV / Excel Export",
            "30 Gün Arama Geçmişi",
            "Email Desteği",
        ],
        highlight: false,
    },
    {
        id: "PRO",
        name: "Growth",
        price: 129,
        credits: 2500,
        description: "Büyüyen ekipler ve ajanslar için.",
        features: [
            "2,500 Kredi / Ay",
            "~250 Arama",
            "Sınırsız Export (Tüm Formatlar)",
            "Email Bulma & Doğrulama",
            "Harita Export (PNG/PDF)",
            "Öncelikli Destek",
        ],
        highlight: true,
    },
    {
        id: "BUSINESS",
        name: "Business",
        price: 349,
        credits: 7500,
        description: "Büyük ölçekli veri operasyonları için.",
        features: [
            "7,500 Kredi / Ay",
            "~750 Arama",
            "Sınırsız Export (Tüm Formatlar)",
            "Tam API Erişimi",
            "Özel Hesap Yöneticisi",
            "Toplu İşlem Desteği",
        ],
        highlight: false,
    },
];

export const CREDIT_COSTS = {
    // Arama Maliyetleri
    SEARCH: 15,            // İlk derin arama başlatma (viewport + ilk batch)
    DEEP_PAGE_LOAD: 8,     // "Daha fazla" ile yeni API çağrıları yaparak ek sonuç getirme
    PAGINATION: 1,         // Cache-only sayfalama (aynı batch içinde)
    RECURSIVE_SPLIT: 1,    // Akıllı tarama: 60 sonuç limitine takılınca hücreyi bölüp yeniden tarama

    // İletişim Bilgisi
    UNLOCK_CONTACT: 5,     // Email/telefon açma (lead başına)

    // Export Maliyetleri
    EXPORT_ROW: 0,         // CSV/Excel/JSON export (ücretsiz)
    EXPORT_PDF: 5,         // PDF harita export
    EXPORT_PNG: 3,         // PNG harita export
};

// Tier-based overrides: plan-specific pricing differentiation.
// Business gets discounted rates as a value-add for the highest tier.
// Keep `CREDIT_COSTS` as defaults; use these maps in business logic when needed.
export const CREDIT_COSTS_BY_TIER = {
    SEARCH: {
        FREE: 15,
        STARTER: 15,
        PRO: 12,
        BUSINESS: 10,
    },
    DEEP_PAGE_LOAD: {
        FREE: 8,
        STARTER: 8,
        PRO: 6,
        BUSINESS: 5,
    },
    PAGE_LOAD: {
        FREE: 1,
        STARTER: 1,
        PRO: 1,
        BUSINESS: 1,
    },
} as const;
