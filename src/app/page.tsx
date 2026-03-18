import type { Metadata } from "next";
import LandingPageClient from "@/components/marketing/LandingPageClient";
import { LANDING_FAQ_ITEMS } from "@/lib/marketing/landing-content";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Canlı Veriden Satışa Hazır Lead Üret";
const description =
  "Zakrom ile scraping, enrichment ve otomasyonu tek akışta birleştirin; satışa hazır lead listelerini daha hızlı üretin.";
const canonicalUrl = toAbsoluteUrl("/");
const ogImageUrl = toAbsoluteUrl("/dashboard-preview.png");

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
    images: [
      {
        url: ogImageUrl,
        width: 1200,
        height: 630,
        alt: "Zakrom workflow ve lead generation dashboard görünümü",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | Zakrom`,
    description,
    images: [ogImageUrl],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Zakrom",
  url: toAbsoluteUrl("/"),
  logo: toAbsoluteUrl("/logo.png"),
  contactPoint: [
    {
      "@type": "ContactPoint",
      contactType: "sales",
      email: "sales@zakrom.io",
    },
  ],
};

const webSiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Zakrom",
  url: toAbsoluteUrl("/"),
  inLanguage: "tr-TR",
};

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: LANDING_FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.answer,
    },
  })),
};

export default function LandingPage() {
  return (
    <>
      <script
        id="ld-organization"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      <script
        id="ld-website"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteSchema) }}
      />
      <script
        id="ld-faq"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <LandingPageClient />
    </>
  );
}
