import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Compass, Sparkles } from "lucide-react";

import MarketingFooter from "@/components/marketing/MarketingFooter";
import { MarketingBreadcrumbs } from "@/components/marketing/MarketingBreadcrumbs";
import { PageBackground } from "@/components/marketing/SectionVisuals";
import SiteHeader from "@/components/marketing/SiteHeader";
import { SOLUTION_PAGES } from "@/lib/marketing/site-structure";
import { toPublicAppUrl } from "@/lib/public-app-url";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

const title = "Çözümler ve Kullanım Senaryoları";
const description =
    "Zakrom'un satış ekipleri, ajanslar ve operasyon odaklı ekipler için hazırladığı kullanım senaryoları.";
const canonicalUrl = toAbsoluteUrl("/solutions");
const ogImageUrl = toAbsoluteUrl("/dashboard-preview.png");
const solutionsSignupHref = toPublicAppUrl("/auth/signup");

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
                alt: "Zakrom solutions overview",
            },
        ],
    },
    twitter: {
        card: "summary_large_image",
        title: `${title} | Zakrom`,
        description,
        images: [ogImageUrl],
    },
};

export default function SolutionsPage() {
    return (
        <PageBackground>
        <div className="min-h-screen text-foreground">
            <SiteHeader />

            <main className="relative z-10 pb-16 pt-24 md:pb-24 md:pt-32">
                <div className="container-fluid">
                    <MarketingBreadcrumbs
                        items={[
                            { label: "Ana sayfa", href: "/" },
                            { label: "Çözümler" },
                        ]}
                    />

                    <section className="public-reveal public-shell-dark p-5 sm:p-6 md:p-10">
                        <div className="grid gap-8 lg:grid-cols-[1.08fr,0.92fr] lg:items-end">
                            <div className="space-y-5">
                                <div className="public-reveal inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400" style={{ animationDelay: "100ms" }}>
                                    <Compass className="h-4 w-4 text-primary" />
                                    Solutions library
                                </div>
                                <h1 className="public-reveal type-display max-w-3xl text-white md:text-[4rem] md:leading-[0.96]" style={{ animationDelay: "200ms" }}>
                                    Ekibine uygun kullanım senaryosunu hızlıca seç.
                                </h1>
                                <p className="public-reveal public-dark-copy max-w-2xl" style={{ animationDelay: "300ms" }}>
                                    Özellik listesi yerine, hangi dikeyde hangi problemi nasıl hızlandırdığını doğrudan gösteren çözüm sayfaları.
                                </p>
                                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                                    <Link
                                        href="/pricing"
                                        className="public-reveal inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-black shadow-[0_24px_50px_-24px_rgba(255,255,255,0.65)] transition-all hover:-translate-y-0.5 hover:bg-zinc-200 sm:justify-start"
                                        style={{ animationDelay: "400ms" }}
                                    >
                                        Pricing
                                        <ArrowRight className="h-4 w-4" />
                                    </Link>
                                    <Link
                                        href={solutionsSignupHref}
                                        className="public-reveal inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-transparent px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/5 sm:justify-start"
                                        style={{ animationDelay: "450ms" }}
                                    >
                                        Start Free Trial
                                    </Link>
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="public-reveal rounded-[24px] border border-white/10 bg-black/40 p-5 backdrop-blur-xl transition-all hover:-translate-y-1 hover:border-white/20" style={{ animationDelay: "250ms" }}>
                                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">Dikey anlatım</p>
                                    <p className="mt-3 text-2xl font-semibold tracking-tight text-white">4 farklı akış</p>
                                    <p className="mt-3 text-sm leading-8 text-zinc-400">
                                        Satış, ajans, operasyon ve saha odaklı ekipler için ayrı problem dili.
                                    </p>
                                </div>
                                <div className="public-reveal rounded-[24px] border border-white/10 bg-black/40 p-5 backdrop-blur-xl transition-all hover:-translate-y-1 hover:border-white/20" style={{ animationDelay: "350ms" }}>
                                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">Karar hızı</p>
                                    <p className="mt-3 text-2xl font-semibold tracking-tight text-white">Tek bakışta uyum</p>
                                    <p className="mt-3 text-sm leading-8 text-zinc-400">
                                        Kullanıcı hangi senaryonun kendisine uyduğunu ana fayda cümlesiyle anlar.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section className="section-gap">
                        <div className="mb-8 max-w-2xl">
                            <div className="public-reveal inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                <Sparkles className="h-4 w-4 text-cyan-400" />
                                Hazır kullanım alanları
                            </div>
                            <h2 className="public-reveal mt-4 type-h1 text-white" style={{ animationDelay: "100ms" }}>Önce problem, sonra araç anlatılır.</h2>
                            <p className="public-reveal mt-3 text-sm leading-8 text-zinc-400" style={{ animationDelay: "150ms" }}>
                                Her çözüm kartı; problem, fayda ve beklenen çıktıyı aynı ritimde anlatır.
                            </p>
                        </div>

                        <div className="grid gap-5 lg:grid-cols-2">
                            {SOLUTION_PAGES.map((solution, index) => (
                                <Link
                                    key={solution.slug}
                                    href={`/solutions/${solution.slug}`}
                                    className="public-reveal public-shell-dark group p-7 transition-all hover:-translate-y-1 hover:border-white/20 hover:bg-zinc-900/40"
                                    style={{ animationDelay: `${200 + index * 100}ms` }}
                                >
                                    <div className="flex flex-col gap-6">
                                        <div className="flex items-center justify-between gap-3">
                                            <span className="rounded-full border border-white/10 bg-black px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">
                                                {solution.eyebrow}
                                            </span>
                                            <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-400 transition-colors group-hover:text-white">
                                                Detay sayfası
                                                <ArrowRight className="h-4 w-4" />
                                            </span>
                                        </div>

                                        <div>
                                            <h3 className="text-2xl font-semibold tracking-tight text-white">
                                                {solution.shortLabel}
                                            </h3>
                                            <p className="mt-3 text-sm leading-8 text-zinc-400">
                                                {solution.description}
                                            </p>
                                        </div>

                                        <div className="grid gap-3 sm:grid-cols-3">
                                            {solution.heroStats.map((stat, statIndex) => (
                                                <div key={stat.label} className="public-reveal rounded-[20px] border border-white/10 bg-black/40 p-4" style={{ animationDelay: `${300 + index * 100 + statIndex * 50}ms` }}>
                                                    <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{stat.label}</p>
                                                    <p className="mt-2 text-sm font-semibold text-white">{stat.value}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </section>
                </div>
            </main>

            <MarketingFooter />
        </div>
        </PageBackground>
    );
}
