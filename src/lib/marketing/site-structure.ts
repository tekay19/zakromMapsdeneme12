export type SolutionSlug =
  | "real-estate"
  | "sales-teams"
  | "agencies"
  | "ecommerce-suppliers";

export type SolutionPage = {
  slug: SolutionSlug;
  shortLabel: string;
  menuTitle: string;
  title: string;
  eyebrow: string;
  description: string;
  heroStats: Array<{ label: string; value: string }>;
  pains: string[];
  outcomes: string[];
  workflow: Array<{ title: string; description: string }>;
  proofTitle: string;
  proofPoints: string[];
};

export type FooterLinkGroup = {
  title: string;
  links: Array<{ label: string; href: string }>;
};

export type FooterSocialLink = {
  label: string;
  href: string;
  icon: "linkedin" | "twitter" | "youtube";
};

export const SOLUTION_PAGES: SolutionPage[] = [
  {
    slug: "real-estate",
    shortLabel: "Emlak",
    menuTitle: "Emlak icin lead bulma",
    title: "Bolgenizdeki emlak agini ve portfoy firsatlarini harita uzerinde gorun.",
    eyebrow: "Solutions / Real Estate",
    description:
      "Zakrom, emlak ofislerini, yatirim odakli alanlari ve dusuk rekabetli bolgeleri tek panelde gormenizi saglar. Harita yogunlugu ile iletisim verisi ayni anda akar.",
    heroStats: [
      { label: "Lead tipi", value: "Ofis + portfoy sahibi" },
      { label: "Gorsel katman", value: "Heatmap + skor kartlari" },
      { label: "Cikti", value: "CRM hazir liste" },
    ],
    pains: [
      "Hangi mahallede hangi ofisin guclu oldugunu elle cikarmak zaman alir.",
      "Rakip yogunlugunu gorunceye kadar saha plani gecikir.",
      "Telefon ve web sitesi verilerini tek tek toplamak ekip kapasitesini yer.",
    ],
    outcomes: [
      "Semt bazli yogunluk haritasi ile firsat alanlarini hizla secersiniz.",
      "4 yildiz alti veya dusuk yorumlu ofisleri filtreleyip hedef listesi uretirsiniz.",
      "Ekipleriniz sahaya cikmadan once dogrulanmis bir pazar gorunumu elde eder.",
    ],
    workflow: [
      {
        title: "Bolgeyi tarayin",
        description: "Sehir, ilce veya mahalle kombinasyonuyla emlak ofislerini grid tarama mantigiyla cekin.",
      },
      {
        title: "Isi haritasini okuyun",
        description: "Yogun kirmizi alanlar rekabeti, mavi-yesil alanlar yeni portfoy acilimi icin boslugu gosterir.",
      },
      {
        title: "Sahaya hazirlayin",
        description: "Telefon, website ve export akisiyla listeyi ekibinizin CRM'ine aktarip aksiyona donusturun.",
      },
    ],
    proofTitle: "Emlak ekibi icin kritik sinyaller",
    proofPoints: [
      "Bolgesel yogunluk, rakip kalitesi ve review hacmi ayni ekranda okunur.",
      "Heatmap ile franchise veya sube acilimi icin daha hizli lokasyon secimi yapilir.",
      "Lead listesi export'a ve dashboard aksiyonlarina iki tikta ulasir.",
    ],
  },
  {
    slug: "sales-teams",
    shortLabel: "Sales",
    menuTitle: "Satis ekipleri icin veri madenciligi",
    title: "B2B satis ekipleri icin filtrelenmis ve zenginlestirilmis hesap listeleri uretin.",
    eyebrow: "Solutions / Sales Teams",
    description:
      "Google Maps uzerindeki ham isletme verisini, kurumsal e-posta sinyalleri ve segmentasyon kurallariyla zenginlestirip outbound hazir pipeline'a donusturun.",
    heroStats: [
      { label: "Takim hizi", value: "Ilk liste dakikalar icinde" },
      { label: "Enrichment", value: "Email + website + telefon" },
      { label: "Teslim", value: "CSV / XLSX / JSON" },
    ],
    pains: [
      "Satisa baslamadan once hedef hesap listesi birden fazla aracta hazirlaniyor.",
      "Yanlis lokasyon veya alakasiz kategori eslesmeleri outbound verimini dusuruyor.",
      "Liste olusturma sureci manuel oldugu icin SDR ekibi operasyonda tikaniyor.",
    ],
    outcomes: [
      "Konum ve kategori bazli hedef hesap listesi tek panelde kurulur.",
      "Email maskesi, kilit acma ve export akisiyla ekip neye odeyecegini net gorur.",
      "Ayni aramalar cache ile tekrarlandiginda ekip daha hizli pipeline doldurur.",
    ],
    workflow: [
      {
        title: "ICP'yi tanimlayin",
        description: "Kategori, lokasyon ve varyantlarla hedef hesabin tam tanimini verin.",
      },
      {
        title: "Kurumsal sinyalleri acin",
        description: "Website ve e-posta sinyallerini workflow icinde gorup ihtiyaca gore kilit acin.",
      },
      {
        title: "CRM'e aktarin",
        description: "Listeyi export edip Salesforce, HubSpot veya dahili operasyon aracina gecirin.",
      },
    ],
    proofTitle: "Outbound ekiplerinin bekledigi kontrol paneli",
    proofPoints: [
      "Filtreleme, enrichment ve export ayni akista kaldigi icin el degisim kaybi azalir.",
      "Business planda API erisimi ile ic entegrasyonlar acilir.",
      "Kredi mantigi ve kullanilan islem tipleri daha seffaf raporlanir.",
    ],
  },
  {
    slug: "agencies",
    shortLabel: "Ajanslar",
    menuTitle: "Ajanslar icin bolgesel pazar tarama",
    title: "Ajans ekipleri icin rakip analizi, yerel SEO ve teklif oncesi pazar haritalari olusturun.",
    eyebrow: "Solutions / Agencies",
    description:
      "Yerel isletme yogunlugunu, rakip kalite sinyallerini ve iletisim verisini ayni sunum kalitesinde toplayarak musterilerinize daha guclu teklif cikarin.",
    heroStats: [
      { label: "Sunum formati", value: "Gorsel rapor + export" },
      { label: "Analiz", value: "Rakip kalite + yogunluk" },
      { label: "Ekip uyumu", value: "Sales + account + ops" },
    ],
    pains: [
      "Teklif oncesi pazar ozeti olusturmak icin farkli ekranlardan veri toplaniyor.",
      "Yerel SEO firsatlarini gormek icin review, kategori ve lokasyon elle birlestiriliyor.",
      "Musteri sunumlari operasyon verisinden kopuk kaliyor.",
    ],
    outcomes: [
      "Rakip yogunlugu ve yorum kalitesiyle daha ikna edici onboarding raporu hazirlarsiniz.",
      "Ajans ekipleri heatmap ve liste ciktilarini ayni sunum dilinde kullanir.",
      "Yerel SEO veya saha satisi teklifleri daha hizli paketlenir.",
    ],
    workflow: [
      {
        title: "Rakipleri cikarın",
        description: "Sehir bazli tum isletmeleri haritaya alip kategori ve puan esikleriyle temizleyin.",
      },
      {
        title: "Sunum diline cevirin",
        description: "Heatmap gorunumu, one cikan kartlar ve export ile client-ready rapor hazirlayin.",
      },
      {
        title: "Takip akisi baslatin",
        description: "Dogrulanan listeyi account ekibine ya da outbound ekibine aktarip takip planini baslatin.",
      },
    ],
    proofTitle: "Ajans tarafinda neyi degistirir",
    proofPoints: [
      "Teklif oncesi analiz suresi kisalir, daha zengin bir pazar resmi cikartilir.",
      "Yerel SEO bosluklari review, kategori ve yogunluk katmanlariyla daha kolay okunur.",
      "Mockup yerine urun benzeri bir deneyimle musterinin icerde ne gorecegi anlatilir.",
    ],
  },
  {
    slug: "ecommerce-suppliers",
    shortLabel: "E-commerce",
    menuTitle: "E-ticaret ve tedarikci agi",
    title: "Toptancilari, dagitim aglarini ve potansiyel magaza noktalarini konum bazli listeleyin.",
    eyebrow: "Solutions / E-commerce & Suppliers",
    description:
      "Zakrom ile fiziksel dagitim, toptanci ve is ortagi aglarini sehir bazli tarayip hangi bolgenin doygun, hangisinin firsat oldugunu tek haritada gorun.",
    heroStats: [
      { label: "Ag yapisi", value: "Toptanci + magaza + dagitim" },
      { label: "Karar hizi", value: "Yeni bolge acilimi" },
      { label: "Cikti", value: "Liste + heatmap + rapor" },
    ],
    pains: [
      "Tedarikci veya bayi agi arastirmasi farkli kaynaklardan toplanan kirik verilerle yapiliyor.",
      "Yeni sehir girisinde hangi bolgelerde fiziksel ag kurmak gerektigi net gorulmuyor.",
      "Satis ve operasyon ekipleri ayni veri modelinde bulusamiyor.",
    ],
    outcomes: [
      "Toptanci ve magaza aglarini ayni panelde gorup bolge secimini hizlandirirsiniz.",
      "Dusuk yogunluklu alanlar yeni dagitim noktasi veya partner bulma icin one cikar.",
      "Liste export'lari saha ekibi, kategori yoneticisi ve operasyon tarafinda ayni veriyle kullanilir.",
    ],
    workflow: [
      {
        title: "Agi bulun",
        description: "Konum bazli tedarikci ve fiziksel nokta aramasini tek arama akisi ile baslatin.",
      },
      {
        title: "Katmanlari filtreleyin",
        description: "Review, website varligi ve kategori esikleriyle en degerli partner adaylarini ayirin.",
      },
      {
        title: "Bolge karari alin",
        description: "Heatmap ve rapor kartlariyla yeni acilim, dagitim ve saha onceligini belirleyin.",
      },
    ],
    proofTitle: "Tedarik ve saha ekipleri icin ne kazandirir",
    proofPoints: [
      "Yeni ulke veya yeni sehir rollout'larinda ilk tarama daha sistematik yapilir.",
      "Operasyon ve BD ekipleri ayni veriyi farkli formatlarda tuketebilir.",
      "Konum bazli partner listeleri daha hizli test edilir ve raporlanir.",
    ],
  },
];

export const FOOTER_LINK_GROUPS: FooterLinkGroup[] = [
  {
    title: "Urun",
    links: [
      { label: "Maps Scraper", href: "/#feature-google-maps-scraper" },
      { label: "Email Finder", href: "/#feature-email-finder" },
      { label: "Heatmap", href: "/#feature-heatmap-analizi" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    title: "Cozumler",
    links: SOLUTION_PAGES.map((solution) => ({
      label: solution.shortLabel,
      href: `/solutions/${solution.slug}`,
    })),
  },
  {
    title: "Destek",
    links: [
      { label: "SSS", href: "/sss" },
      { label: "Iletisim", href: "mailto:sales@zakrom.io" },
      { label: "Kullanim Kilavuzu", href: "/sss" },
      { label: "API Dokumantasyonu", href: "/pricing" },
    ],
  },
  {
    title: "Uyumluluk",
    links: [
      { label: "KVKK", href: "/sss#kvkk-gdpr" },
      { label: "GDPR", href: "/sss#kvkk-gdpr" },
      { label: "Stripe odeme guvenligi", href: "/sss#stripe-sureci" },
      { label: "Guvenlik SSS", href: "/sss#business-guvenlik" },
    ],
  },
  {
    title: "Sirket ve Yasal",
    links: [
      { label: "Hakkimizda", href: "/solutions" },
      { label: "Gizlilik Politikasi", href: "/gizlilik-politikasi" },
      { label: "Kullanici Sozlesmesi", href: "/kullanim-kosullari" },
      { label: "Cerez Politikasi", href: "/cerez-politikasi" },
    ],
  },
];

export const FOOTER_SOCIAL_LINKS: FooterSocialLink[] = [
  { label: "LinkedIn", href: "https://www.linkedin.com", icon: "linkedin" },
  { label: "Twitter", href: "https://x.com", icon: "twitter" },
  { label: "YouTube", href: "https://www.youtube.com", icon: "youtube" },
];

export const FOOTER_TRUST_LINES = [
  "Zakrom, verileri Google Maps'in halka açık kaynaklarından kullanım sınırları içinde işler.",
  "Veriler haftalık dump'lardan değil, arama akışına yakın canlı sorgulardan beslenir.",
  "Tüm trafik SSL ile taşınır; kullanıcıya ait hassas güvenlik anahtarları şifreli olarak saklanır.",
];

export function getSolutionBySlug(slug: string) {
  return SOLUTION_PAGES.find((solution) => solution.slug === slug);
}
