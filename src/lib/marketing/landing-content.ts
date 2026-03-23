import { toPublicAppUrl } from "@/lib/public-app-url";

export type FeatureIconKey = "scraper" | "email" | "heatmap" | "export" | "segment";
export type SolutionIconKey = "realtor" | "sales" | "agency" | "franchise";

const freeTrialHref = toPublicAppUrl("/auth/signup");

export type FeatureMenuItem = {
    id: string;
    title: string;
    description: string;
    href: string;
    icon: FeatureIconKey;
};

export type SolutionMenuItem = {
    id: string;
    title: string;
    description: string;
    href: string;
    icon: SolutionIconKey;
};

export type FaqItem = {
    id: string;
    question: string;
    answer: string;
};

export type IntegrationItem = {
    id: string;
    label: string;
    brandColor: string;
    abbr: string;
};

export type FooterLegalLink = {
    label: string;
    href: string;
};

export type FooterLegalBadge = {
    label: string;
    description: string;
};

export const FEATURE_MENU_ITEMS: FeatureMenuItem[] = [
    {
        id: "google-maps-scraper",
        title: "Google Maps Scraper",
        description: "Şehir, semt ve kategori bazlı işletme verilerini hızlıca çekin.",
        href: "/#feature-google-maps-scraper",
        icon: "scraper",
    },
    {
        id: "email-finder",
        title: "Email Finder",
        description: "İşletmelere ait doğrulanabilir iletişim kanallarını tespit edin.",
        href: "/#feature-email-finder",
        icon: "email",
    },
    {
        id: "heatmap-analizi",
        title: "Heatmap Analizi",
        description: "Lokasyon yoğunluklarını harita üzerinde pazar fırsatına dönüştürün.",
        href: "/#feature-heatmap-analizi",
        icon: "heatmap",
    },
    {
        id: "export",
        title: "Export (CSV/XLSX/JSON)",
        description: "Filtrelenmiş veri setlerini CRM veya BI akışına doğrudan aktarın.",
        href: "/#feature-export",
        icon: "export",
    },
    {
        id: "segmentasyon",
        title: "Akıllı Filtreleme ve Segmentasyon",
        description: "Sektör, puan, yorum hacmi ve iletişim verisine göre hedef oluşturun.",
        href: "/#feature-segmentasyon",
        icon: "segment",
    },
];

export const SOLUTION_MENU_ITEMS: SolutionMenuItem[] = [
    {
        id: "realtor",
        title: "Emlakçılar için Lead Bulma",
        description: "Bölgesel işletme ağını çıkarıp portföy genişletme fırsatlarını tespit edin.",
        href: "/solutions/real-estate",
        icon: "realtor",
    },
    {
        id: "sales",
        title: "Satış Ekipleri için Veri Madenciliği",
        description: "Soğuk arama listelerini güncel ve temas edilebilir veriyle besleyin.",
        href: "/solutions/sales-teams",
        icon: "sales",
    },
    {
        id: "agency",
        title: "Ajanslar için Bölgesel Pazar Tarama",
        description: "Ajans müşterilerine şehir bazlı pazar raporu ve hedef liste üretin.",
        href: "/solutions/agencies",
        icon: "agency",
    },
    {
        id: "franchise",
        title: "Franchise Büyüme Ekipleri için Lokasyon Analizi",
        description: "Rekabet yoğunluğunu okuyup doğru lokasyona yatırım kararını hızlandırın.",
        href: "/solutions/ecommerce-suppliers",
        icon: "franchise",
    },
];

export const FAQ_ITEMS: FaqItem[] = [
    {
        id: "platform-ne-vaat-ediyor",
        question: "Zakrom tam olarak ne vaat ediyor?",
        answer: "Zakrom, Google Maps tabanlı işletme verisini satışa hazır hedef listeye dönüştürmeyi vaat eder. Yani aynı panelde pazar taraması yapar, işletmeleri filtreler, iletişim sinyallerini zenginleştirir ve çıktıyı CRM'e uygun formatta dışa aktarmanı sağlar.",
    },
    {
        id: "sistem-nasil-calisiyor",
        question: "Sistem teknik olarak nasıl çalışıyor?",
        answer: "Akış 3 adımda çalışır: 1) şehir + sektör sorgusu ile Google kaynaklı işletmeler çekilir, 2) sonuçlar filtrelenir ve kullanıcıya raporlanır, 3) seçili kayıtlar CSV/XLSX/JSON olarak dışa aktarılır. Uygun planlarda email zenginleştirme ve görsel export adımları da devreye girer.",
    },
    {
        id: "kredi-nasil-isler",
        question: "Kredi sistemi nasıl işler, hangi işlem ne kadar tüketir?",
        answer: "Arama başlatma, sayfa yükleme ve iletişim kilidi açma işlemleri kredi tüketir. Güncel maliyetler plan ekranında şeffaf şekilde listelenir: arama başlatma, pagination, email açma ve görsel export maliyetleri ayrı ayrı gösterilir.",
    },
    {
        id: "kredi-yenilenme",
        question: "Krediler ne zaman yenilenir?",
        answer: "Aktif aboneliği olan planlarda kredi hakkın her fatura döneminde yenilenir. Dönem içi kullanımını Ayarlar > Faturalandırma ve kullanım ekranlarından takip edebilirsin.",
    },
    {
        id: "kredi-devretme",
        question: "Kullanılmayan krediler devreder mi?",
        answer: "Varsayılan modelde kullanılmayan krediler sonraki döneme taşınmaz. Bu yaklaşım; dönemsel kullanım, maliyet ve kapasiteyi öngörülebilir tutmak için uygulanır.",
    },
    {
        id: "veri-guncellik",
        question: "Veriler ne kadar güncel ve doğruluğu nasıl ele alıyorsunuz?",
        answer: "Sonuçlar sorgu anında kaynaktan alınır ve performans için cache mekanizması kullanılır. Bu nedenle veriler canlı kaynağa yakın güncellikte sunulur; ancak telefon, adres, web sitesi gibi alanlar dış kaynağın güncelleme hızına bağlı olarak zaman içinde değişebilir.",
    },
    {
        id: "realtime-ne-demek",
        question: "Gerçek zamanlı doğruluk ifadesi ne anlama geliyor?",
        answer: "Gerçek zamanlı doğruluk; sonuçların statik bir eski dump'tan değil, sorgu akışı sırasında canlı kaynağa dayanması anlamına gelir. Bu, daha güncel pazar görünümü sağlar; yine de kaynak platformdaki değişiklikler anlık olarak farklılık yaratabilir.",
    },
    {
        id: "email-finder-aciklama",
        question: "Email Finder özelliği neyi yapar, neyi garanti etmez?",
        answer: "Email Finder, uygun planlarda işletmelere ait iletişim sinyallerini zenginleştirir ve bulduğu kayıtları workflow içinde gösterir. Garanti ettiği şey iş akışını hızlandırmaktır; her işletmede kesin email bulunacağı veya her emailin dönüş sağlayacağı garanti edilmez.",
    },
    {
        id: "heatmap-ne-ise-yarar",
        question: "Heatmap analizi bana pratikte ne kazandırır?",
        answer: "Heatmap, yoğunluk ve fırsat kümelerini görselleştirerek saha/satış önceliğini belirlemeni sağlar. Özellikle yeni bölge açılımı, ajans tekliflendirmesi ve satış rotası planlamasında 'önce nereyi hedeflemeliyim' sorusuna hızlı cevap verir.",
    },
    {
        id: "ucretsizden-ucretliye",
        question: "Ücretsiz plandan ücretli plana geçince ne değişir?",
        answer: "Daha yüksek kredi kapasitesi, daha geniş geçmiş penceresi, daha yüksek işlem limitleri ve planına göre email zenginleştirme, görsel export veya API erişimi gibi gelişmiş özellikler açılır.",
    },
    {
        id: "api-ve-export",
        question: "Veriyi kendi sistemime nasıl aktarabilirim?",
        answer: "Platform CSV/XLSX/JSON export verir; böylece CRM, BI veya iç operasyon araçlarına kolayca aktarım yapabilirsin. Business seviyesinde API erişimiyle entegrasyonlar daha otomatik hale getirilebilir.",
    },
    {
        id: "abonelik-iptal",
        question: "Aboneliğimi nasıl iptal ederim?",
        answer: "Dashboard > Ayarlar > Faturalandırma üzerinden Stripe müşteri portalına geçip aboneliğini iptal edebilirsin. İptal sonrası erişim, mevcut fatura döneminin sonuna kadar devam eder.",
    },
    {
        id: "stripe-sureci",
        question: "Stripe ödeme ve iade süreci nasıl yönetiliyor?",
        answer: "Ödemeler Stripe altyapısı üzerinden güvenli biçimde işlenir. İade/değişiklik talepleri plan, dönem ve destek politikasına göre değerlendirilir; ödeme tarafındaki teknik süreç Stripe standartlarına dayanır.",
    },
    {
        id: "kvkk-gdpr",
        question: "KVKK ve GDPR uyumu nasıl ele alınıyor?",
        answer: "Zakrom, veri işleme süreçlerini KVKK ve GDPR ilkeleriyle uyumlu olacak şekilde dokümante eder. Erişim kontrolü, veri saklama politikası, ödeme güvenliği ve kullanıcı talepleri bu çerçevede yönetilir.",
    },
    {
        id: "business-guvenlik",
        question: "Business planında güvenlik ve veri koruma nasıl ele alınıyor?",
        answer: "Business planı yüksek hacimli ekipler için tasarlanır. Erişim güvenliği, işlem logları, ödeme güvenliği ve veri işleme süreçleri kurumsal kullanım beklentisine göre yapılandırılır; GDPR/KVKK çerçevesi açık şekilde dokümante edilir.",
    },
    {
        id: "yapay-zeka-entegrasyonu",
        question: "Zakrom yapay zeka (AI Agent) teknolojisini nasıl kullanıyor?",
        answer: "Zakrom, 'Zero-Touch' veri toplama prensibiyle çalışır. Arka plandaki AI ajanları, Google Maps, web siteleri ve sosyal medya sinyallerini tarayarak ham veriyi anlamlandırır. Bu sayede sadece işletme adı değil, faaliyet alanı, aktiflik durumu ve iletişim kanalları da otomatik olarak doğrulanır.",
    },
    {
        id: "manuel-fark",
        question: "Manuel Google Maps aramasından farkı nedir?",
        answer: "Manuel aramada sadece yüzeysel veriyi görürsünüz ve tek tek kopyalamak zorunda kalırsınız. Zakrom ise 1) Saniyeler içinde binlerce işletmeyi tarar, 2) Telefon, email ve web sitesi verisini zenginleştirir, 3) Pazar yoğunluğunu heatmap ile görselleştirir, 4) Veriyi CRM uyumlu formatta (Excel/CSV) dışa aktarır. Bir satış ekibinin 1 haftada yapacağı işi 5 dakikada tamamlar.",
    },
    {
        id: "lead-kalitesi",
        question: "Lead kalitesi nasıl, veriler ne kadar doğru?",
        answer: "Lead (potansiyel müşteri) kalitesi, verinin tazeliğine bağlıdır. Zakrom, statik (eski) veritabanı satmaz; sorguyu o an canlı Google Maps verisi üzerinden yapar. 'Strict Filter' algoritmamız ise yanlış şehir veya kategori eşleşmelerini temizler. Bu sayede %99'a varan doğruluk oranıyla, sadece gerçekten faaliyet gösteren işletmelere ulaşırsınız.",
    },
];

export const INTEGRATION_ITEMS: IntegrationItem[] = [
    { id: "hubspot",    label: "HubSpot",       brandColor: "#FF7A59", abbr: "HS" },
    { id: "salesforce", label: "Salesforce",    brandColor: "#00A1E0", abbr: "SF" },
    { id: "pipedrive",  label: "Pipedrive",     brandColor: "#017737", abbr: "PD" },
    { id: "zapier",     label: "Zapier",        brandColor: "#FF4A00", abbr: "ZP" },
    { id: "make",       label: "Make",          brandColor: "#6D00CC", abbr: "MK" },
    { id: "gsheets",    label: "Google Sheets", brandColor: "#34A853", abbr: "GS" },
    { id: "slack",      label: "Slack",         brandColor: "#611F69", abbr: "SL" },
    { id: "airtable",   label: "Airtable",      brandColor: "#FCB400", abbr: "AT" },
    { id: "notion",     label: "Notion",        brandColor: "#111111", abbr: "NT" },
];

export const FOOTER_LEGAL_LINKS: FooterLegalLink[] = [
    { label: "Gizlilik Politikası", href: "/gizlilik-politikasi" },
    { label: "Kullanım Koşulları", href: "/kullanim-kosullari" },
    { label: "Çerez Politikası", href: "/cerez-politikasi" },
];

export const FOOTER_LEGAL_BADGES: FooterLegalBadge[] = [
    {
        label: "GDPR Uyumlu",
        description: "Veri işleme süreçleri Avrupa veri koruma ilkelerine göre yapılandırılır.",
    },
    {
        label: "KVKK Uyumlu",
        description: "Kişisel veriler Türkiye mevzuatına uygun olarak işlenir ve korunur.",
    },
    {
        label: "Stripe ile Güvenli Ödeme",
        description: "Ödeme işlemleri PCI uyumlu Stripe altyapısı üzerinden gerçekleştirilir.",
    },
];

export type SocialProofLogo = {
    id: string;
    label: string;
    wordmarkFallback: string;
    imageSrc?: string;
};

export type SocialMetric = {
    id: string;
    value: string;
    label: string;
    detail: string;
};

export type LandingFeatureIconKey = "live-data" | "enrichment" | "outreach" | "integrations";

export type FeatureBenefit = {
    id: string;
    title: string;
    description: string;
    href: string;
    icon: LandingFeatureIconKey;
};

export type HowItWorksStep = {
    id: string;
    step: string;
    title: string;
    description: string;
};

export type UseCaseIconKey = "sales" | "agency" | "founder" | "growth";

export type UseCaseItem = {
    id: string;
    title: string;
    description: string;
    metricLabel: string;
    metricValue: string;
    href: string;
    icon: UseCaseIconKey;
};

export type TestimonialItem = {
    id: string;
    role: string;
    company: string;
    quote: string;
    metric: string;
};

export type ResourceMenuItem = {
    id: string;
    label: string;
    href: string;
    description: string;
};

export type LandingFooterGroup = {
    title: string;
    links: Array<{ label: string; href: string }>;
};

export const LANDING_PRODUCT_ITEMS: FeatureBenefit[] = [
    {
        id: "live-data",
        title: "Canlı Veri Toplama",
        description: "Web'den ve iş akışlarından güncel sinyalleri gerçek zamanlı yakalayın.",
        href: "/#feature-live-data",
        icon: "live-data",
    },
    {
        id: "lead-enrichment",
        title: "Lead Enrichment",
        description: "Email, website, kategori ve sinyal verisini tek kayıtta birleştirin.",
        href: "/#feature-lead-enrichment",
        icon: "enrichment",
    },
    {
        id: "automated-outreach",
        title: "Otomatik Outreach",
        description: "Hazır listeleri outreach ve follow-up akışlarına bağlayın.",
        href: "/#feature-automated-outreach",
        icon: "outreach",
    },
    {
        id: "easy-integrations",
        title: "Kolay Entegrasyon",
        description: "HubSpot, Salesforce, Sheets ve webhook akışlarına hızlıca bağlanın.",
        href: "/#feature-easy-integrations",
        icon: "integrations",
    },
];

export const SOCIAL_PROOF_LOGOS: SocialProofLogo[] = [
    { id: "northstar", label: "Northstar Labs", wordmarkFallback: "Northstar" },
    { id: "pipeline", label: "Pipeline IQ", wordmarkFallback: "Pipeline IQ" },
    { id: "signal", label: "Signal Forge", wordmarkFallback: "Signal Forge" },
    { id: "relay", label: "Relay Cloud", wordmarkFallback: "Relay Cloud" },
    { id: "growthloop", label: "GrowthLoop", wordmarkFallback: "GrowthLoop" },
    { id: "stack", label: "Stackline Ops", wordmarkFallback: "Stackline Ops" },
];

export const SOCIAL_METRICS: SocialMetric[] = [
    {
        id: "daily-events",
        value: "3.2M+",
        label: "günlük işlem",
        detail: "Canlı tarama, enrichment ve workflow event'i",
    },
    {
        id: "active-users",
        value: "42k+",
        label: "aktif kullanıcı",
        detail: "Satış, growth ve operasyon ekipleri tarafından kullanılıyor",
    },
    {
        id: "generated-leads",
        value: "180M+",
        label: "oluşturulan lead kaydı",
        detail: "Segmentlenmiş ve aksiyona hazır veri akışlarında işlendi",
    },
];

export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
    {
        id: "collect",
        step: "01",
        title: "Veriyi çek",
        description: "Kaynakları tarayın, hedef segmentinizi ve canlı sinyalleri toplayın.",
    },
    {
        id: "enrich",
        step: "02",
        title: "Filtrele ve zenginleştir",
        description: "Gürültüyü temizleyin, lead kalitesini artırın ve doğru kayıtları öne çıkarın.",
    },
    {
        id: "activate",
        step: "03",
        title: "Aksiyon başlat",
        description: "CRM'e gönderin, outreach'i tetikleyin ve pipeline akışını başlatın.",
    },
];

export const USE_CASE_ITEMS: UseCaseItem[] = [
    {
        id: "sales",
        title: "Sales Teams",
        description: "Daha hızlı prospect listesi, daha temiz pipeline ve daha az manuel araştırma.",
        metricLabel: "Lead sourcing",
        metricValue: "4x faster",
        href: "/#solution-sales",
        icon: "sales",
    },
    {
        id: "agencies",
        title: "Agencies",
        description: "Müşteri bazlı lead sourcing'i ölçekleyin ve operasyonları tek akışta toplayın.",
        metricLabel: "Teslim süresi",
        metricValue: "72% daha kısa",
        href: "/#solution-agencies",
        icon: "agency",
    },
    {
        id: "founders",
        title: "Founders",
        description: "İlk satış listesini manuel iş olmadan kurun ve pazara daha hızlı çıkın.",
        metricLabel: "İlk liste",
        metricValue: "Aynı gün",
        href: "/#solution-founders",
        icon: "founder",
    },
    {
        id: "growth",
        title: "Growth Marketers",
        description: "Segment bazlı sinyal toplama, enrichment ve otomasyonu aynı operasyonda yönetin.",
        metricLabel: "Segment deneyi",
        metricValue: "Daha sık",
        href: "/#solution-growth",
        icon: "growth",
    },
];

export const TESTIMONIAL_ITEMS: TestimonialItem[] = [
    {
        id: "growth-lead",
        role: "Head of Growth",
        company: "B2B SaaS",
        quote: "Zakrom ile manuel araştırmayı bıraktık; ekip haftalık lead üretimini 4x artırdı.",
        metric: "4x faster lead sourcing",
    },
    {
        id: "agency-founder",
        role: "Agency Founder",
        company: "Lead Gen Agency",
        quote: "Müşteri listelerini hazırlama süremiz saatlerden dakikalara indi.",
        metric: "72% time saved",
    },
    {
        id: "sales-ops",
        role: "Sales Ops Manager",
        company: "Automation Team",
        quote: "Lead kalitesi yükseldi, tekrar eden veri temizliği ciddi şekilde azaldı.",
        metric: "31% higher reply quality",
    },
];

export const LANDING_FAQ_ITEMS: FaqItem[] = [
    {
        id: "landing-what-does-it-do",
        question: "Zakrom ne yapar?",
        answer: "Zakrom; scraping, enrichment ve otomasyonu tek akışta birleştirerek ekiplerin satışa hazır lead üretmesini sağlar.",
    },
    {
        id: "landing-platforms",
        question: "Hangi platformlarla çalışır?",
        answer: "Google Maps odaklı veri toplama akışları kurar ve çıktıları CRM ile operasyon araçlarına hazırlar.",
    },
    {
        id: "landing-data-processing",
        question: "Veriler nasıl işlenir?",
        answer: "Canlı kaynaklardan gelen sinyaller filtrelenir, zenginleştirilir ve aksiyona hazır kayıtlar halinde sunulur.",
    },
    {
        id: "landing-integrations",
        question: "Entegrasyon var mı?",
        answer: "Evet. HubSpot, Salesforce, Sheets ve webhook tabanlı akışlara uygun çıktılar üretir.",
    },
    {
        id: "landing-trial",
        question: "Trial var mı?",
        answer: "Evet. Ücretsiz başlayıp kullanım arttıkça daha yüksek hacimli planlara geçebilirsiniz.",
    },
];

export const RESOURCE_MENU_ITEMS: ResourceMenuItem[] = [
    {
        id: "guides",
        label: "Guides",
        href: "/guides",
        description: "Kurulum ve kullanım rehberleri",
    },
    {
        id: "faq",
        label: "FAQ",
        href: "/sss",
        description: "Sık sorulan sorular ve ürün yanıtları",
    },
];

export const LANDING_FOOTER_GROUPS: LandingFooterGroup[] = [
    {
        title: "Product",
        links: [
            { label: "Live Data", href: "/#feature-live-data" },
            { label: "Lead Enrichment", href: "/#feature-lead-enrichment" },
            { label: "Automated Outreach", href: "/#feature-automated-outreach" },
            { label: "Integrations", href: "/#feature-easy-integrations" },
        ],
    },
    {
        title: "Solutions",
        links: [
            { label: "Sales Teams", href: "/#solution-sales" },
            { label: "Agencies", href: "/#solution-agencies" },
            { label: "Founders", href: "/#solution-founders" },
            { label: "Growth Marketers", href: "/#solution-growth" },
        ],
    },
    {
        title: "Pricing",
        links: [
            { label: "Plans", href: "/pricing" },
            { label: "Credits", href: "/sss#kredi-nasil-isler" },
            { label: "Free Trial", href: freeTrialHref },
        ],
    },
    {
        title: "Resources",
        links: [
            { label: "Guides", href: "/guides" },
            { label: "FAQ", href: "/sss" },
        ],
    },
    {
        title: "Legal",
        links: [
            { label: "Privacy Policy", href: "/gizlilik-politikasi" },
            { label: "Terms", href: "/kullanim-kosullari" },
            { label: "Cookie Policy", href: "/cerez-politikasi" },
        ],
    },
];
