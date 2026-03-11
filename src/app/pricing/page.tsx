import type { Metadata } from "next";
import PricingPageClient from "@/components/marketing/PricingPageClient";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Fiyatlandırma";
const description =
  "Zakrom fiyatlandırma planlarını inceleyin. İhtiyacınıza göre kredi, export ve lead toplama kapasitesini karşılaştırın.";
const canonicalUrl = toAbsoluteUrl("/pricing");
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
        alt: "Zakrom fiyatlandırma ve plan karşılaştırma ekranı",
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

export default function PricingPage() {
  return <PricingPageClient />;
}
