import type { Metadata } from "next";
import FAQPageClient from "@/components/marketing/FAQPageClient";
import { FAQ_ITEMS } from "@/lib/marketing/landing-content";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Sıkça Sorulan Sorular";
const description =
    "Zakrom Google Maps lead bulma servisi hakkında merak edilenler. Konum filtreleme teknolojisi, kredi kullanımı ve üyelik planları.";
const canonicalUrl = toAbsoluteUrl("/sss");

export const metadata: Metadata = {
    title,
    description,
    alternates: {
        canonical: canonicalUrl,
    },
    openGraph: {
        title: `${title} | Zakrom`,
        description,
        url: canonicalUrl,
        siteName: "Zakrom",
        locale: "tr_TR",
        type: "website",
    },
};

// Start with new items
const NEW_ITEMS = [
    {
        question: "Arama sonuçlarında hedeflediğim şehir veya semt dışından işletmeler çıkıyor mu?",
        answer: "Hayır. Zakrom, 'Strict Location Filtering' teknolojisi ile çalışır. Aradığınız veya hedeflediğiniz lokasyon dışında kalan tüm sonuçları, adres verisini analiz ederek filtreler. Google Maps bazen yakın çevre sonuçlarını döndürse de, Zakrom bunları sizin için temizler. Böylece listeniz %100 hedeflediğiniz lokasyona ait olur."
    }
];

const ALL_FAQ_ITEMS = [...NEW_ITEMS, ...FAQ_ITEMS];

const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: ALL_FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
        },
    })),
};

export default function FAQPage() {
    return (
        <>
            <script
                id="ld-faq-sss"
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
            />
            <FAQPageClient />
        </>
    );
}
