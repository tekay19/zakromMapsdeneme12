import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CircleCheck, Layers3, MapPinned, ShieldCheck } from "lucide-react";

import MarketingFooter from "@/components/marketing/MarketingFooter";
import { MarketingBreadcrumbs } from "@/components/marketing/MarketingBreadcrumbs";
import { PageBackground } from "@/components/marketing/SectionVisuals";
import SiteHeader from "@/components/marketing/SiteHeader";
import { getSolutionBySlug, SOLUTION_PAGES } from "@/lib/marketing/site-structure";
import { toPublicAppUrl } from "@/lib/public-app-url";
import { toAbsoluteUrl } from "@/lib/seo/site-url";

type SolutionPageProps = {
    params: Promise<{ slug: string }>;
};

const solutionDetailSignupHref = toPublicAppUrl("/auth/signup");

export function generateStaticParams() {
    return SOLUTION_PAGES.map((solution) => ({ slug: solution.slug }));
}

export async function generateMetadata({ params }: SolutionPageProps): Promise<Metadata> {
    const { slug } = await params;
    const solution = getSolutionBySlug(slug);

    if (!solution) {
        return {
            title: "Çözüm bulunamadı | Zakrom",
        };
    }

    const canonicalUrl = toAbsoluteUrl(`/solutions/${solution.slug}`);
    const description = solution.description;
    const ogImageUrl = toAbsoluteUrl("/dashboard-preview.png");

    return {
        title: `${solution.shortLabel} için lead bulma`,
        description,
        alternates: {
            canonical: canonicalUrl,
        },
        openGraph: {
            title: `${solution.shortLabel} için lead bulma | Zakrom`,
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
                    alt: `${solution.shortLabel} için Zakrom solution page`,
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: `${solution.shortLabel} için lead bulma | Zakrom`,
            description,
            images: [ogImageUrl],
        },
    };
}

export default async function SolutionDetailPage({ params }: SolutionPageProps) {
    const { slug } = await params;
    const solution = getSolutionBySlug(slug);

    if (!solution) {
        notFound();
    }

    return (
        <PageBackground>
        <div className="min-h-screen text-foreground">
            <SiteHeader />

            <main className="relative z-10 pb-16 pt-24 md:pb-24 md:pt-32">
                <div className="container-fluid">
                    <MarketingBreadcrumbs
                        items={[
                            { label: "Ana sayfa", href: "/" },
                            { label: "Çözümler", href: "/solutions" },
                            { label: solution.shortLabel },
                        ]}
                    />

                    <section className="public-reveal public-shell-dark p-5 sm:p-6 md:p-10">
                        <div className="grid gap-8 lg:grid-cols-[1.08fr,0.92fr] lg:items-end">
                            <div className="space-y-5">
                                <span className="public-reveal inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400" style={{ animationDelay: "100ms" }}>
                                    <MapPinned className="h-4 w-4 text-primary" />
                                    {solution.eyebrow}
                                </span>
                                <h1 className="public-reveal type-display max-w-3xl text-white md:text-[4rem] md:leading-[0.96]" style={{ animationDelay: "200ms" }}>
                                    {solution.title}
                                </h1>
                                <p className="public-reveal public-dark-copy max-w-2xl" style={{ animationDelay: "300ms" }}>
                                    {solution.description}
                                </p>
                                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                                    <Link
                                        href={solutionDetailSignupHref}
                                        className="public-reveal inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-black shadow-[0_24px_50px_-24px_rgba(255,255,255,0.65)] transition-all hover:-translate-y-0.5 hover:bg-zinc-200 sm:justify-start"
                                        style={{ animationDelay: "400ms" }}
                                    >
                                        Start Free Trial
                                        <ArrowRight className="h-4 w-4" />
                                    </Link>
                                    <Link
                                        href="/pricing"
                                        className="public-reveal inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-transparent px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-white/5 sm:justify-start"
                                        style={{ animationDelay: "450ms" }}
                                    >
                                        Pricing
                                    </Link>
                                </div>
                            </div>

                            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
                                {solution.heroStats.map((stat, index) => (
                                    <div key={stat.label} className="public-reveal rounded-[22px] border border-white/10 bg-black/40 p-4 backdrop-blur-xl transition-all sm:rounded-[24px] sm:p-5" style={{ animationDelay: `${250 + index * 100}ms` }}>
                                        <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">{stat.label}</p>
                                        <p className="mt-3 text-lg font-semibold text-white">{stat.value}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>

                    <section className="section-gap">
                        <div className="grid gap-5 lg:grid-cols-2">
                            <article className="public-reveal rounded-[32px] border border-white/10 bg-black/50 p-7 backdrop-blur-xl transition-all hover:bg-zinc-900/60" style={{ animationDelay: "200ms" }}>
                                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                    <Layers3 className="h-4 w-4 text-primary" />
                                    Sorunlar
                                </div>
                                <h2 className="text-2xl font-semibold tracking-tight text-white">
                                    Ekibin çözmeye çalıştığı ana problem
                                </h2>
                                <div className="mt-5 space-y-3">
                                    {solution.pains.map((pain, painIndex) => (
                                        <div key={pain} className="public-reveal rounded-[20px] border border-white/5 bg-white/[0.02] p-4 text-sm leading-8 text-zinc-300" style={{ animationDelay: `${300 + painIndex * 50}ms` }}>
                                            {pain}
                                        </div>
                                    ))}
                                </div>
                            </article>

                            <article className="public-reveal rounded-[32px] border border-white/10 bg-black/50 p-7 backdrop-blur-xl transition-all hover:bg-zinc-900/60" style={{ animationDelay: "300ms" }}>
                                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                    <CircleCheck className="h-4 w-4 text-emerald-400" />
                                    Sonuçlar
                                </div>
                                <h2 className="text-2xl font-semibold tracking-tight text-white">
                                    Zakrom ile görünür hale gelen çıktı
                                </h2>
                                <div className="mt-5 space-y-3">
                                    {solution.outcomes.map((outcome, outcomeIndex) => (
                                        <div key={outcome} className="public-reveal rounded-[22px] border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm leading-8 text-emerald-100" style={{ animationDelay: `${350 + outcomeIndex * 50}ms` }}>
                                            {outcome}
                                        </div>
                                    ))}
                                </div>
                            </article>
                        </div>
                    </section>

                    <section className="section-gap">
                        <div className="mb-8 max-w-2xl">
                            <p className="public-reveal text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">Workflow</p>
                            <h2 className="public-reveal mt-3 type-h1 text-white" style={{ animationDelay: "100ms" }}>Adım adım kullanım akışı</h2>
                            <p className="public-reveal mt-3 text-sm leading-8 text-zinc-400" style={{ animationDelay: "150ms" }}>
                                Bu çözüm sayfası teknik özellik listesi değil; hangi iş adımının nasıl hızlandığını net gösteren akış.
                            </p>
                        </div>

                        <div className="grid gap-4 lg:grid-cols-3">
                            {solution.workflow.map((step, index) => (
                                <article key={step.title} className="public-reveal rounded-[32px] border border-white/10 bg-black/50 p-6 backdrop-blur-xl transition-all hover:bg-zinc-900/60" style={{ animationDelay: `${200 + index * 100}ms` }}>
                                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-xs font-semibold tracking-[0.18em] text-black">
                                        0{index + 1}
                                    </span>
                                    <h3 className="mt-5 text-xl font-semibold text-white">{step.title}</h3>
                                    <p className="mt-3 text-sm leading-8 text-zinc-400">{step.description}</p>
                                </article>
                            ))}
                        </div>
                    </section>

                    <section className="grid gap-5 pb-6 lg:grid-cols-[1.05fr,0.95fr]">
                        <article className="public-reveal rounded-[32px] border border-white/10 bg-black/50 p-7 backdrop-blur-xl transition-all hover:bg-zinc-900/60" style={{ animationDelay: "200ms" }}>
                            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                                Güven ve ikna
                            </div>
                            <h2 className="text-2xl font-semibold tracking-tight text-white">
                                {solution.proofTitle}
                            </h2>
                            <div className="mt-5 space-y-3">
                                {solution.proofPoints.map((point, pointIndex) => (
                                    <div key={point} className="public-reveal rounded-[20px] border border-white/5 bg-white/[0.02] p-4 text-sm leading-8 text-zinc-300" style={{ animationDelay: `${300 + pointIndex * 50}ms` }}>
                                        {point}
                                    </div>
                                ))}
                            </div>
                        </article>

                        <article className="public-reveal public-shell-dark public-beam p-7 text-white" style={{ animationDelay: "300ms" }}>
                            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200/55">
                                Sonraki adım
                            </p>
                            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-white">
                                Bu senaryoyu denemeye veya plan karşılaştırmaya bağla.
                            </h2>
                            <p className="mt-3 text-sm leading-7 text-slate-300">
                                Kullanıcı burada çözüm dilini gördükten sonra pricing ve signup akışına tek CTA ile geçmeli.
                            </p>
                            <div className="mt-6 grid gap-3">
                                <Link
                                    href="/pricing"
                                    className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-100"
                                >
                                    Planları karşılaştır
                                    <ArrowRight className="h-4 w-4" />
                                </Link>
                                <Link
                                    href="/solutions"
                                    className="inline-flex h-12 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                                >
                                    Diğer çözümleri gör
                                </Link>
                            </div>
                        </article>
                    </section>
                </div>
            </main>

            <MarketingFooter />
        </div>
        </PageBackground>
    );
}
