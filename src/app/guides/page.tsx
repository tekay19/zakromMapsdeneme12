import type { Metadata } from "next";

import GuidesPageClient from "@/app/guides/GuidesPageClient";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

export const metadata: Metadata = {
    title: "Guides",
    description: "Zakrom kurulumu, workflow tasarımı ve entegrasyon kullanımı için rehberler.",
    alternates: {
        canonical: toAbsoluteUrl("/guides"),
    },
};

export default function GuidesPage() {
    return <GuidesPageClient />;
}
