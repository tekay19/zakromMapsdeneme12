"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, useScroll, useTransform, AnimatePresence } from "framer-motion";
import { ArrowRight, Database, Mail, Map, Workflow, Users, Building2, Rocket, TrendingUp, Shield, Globe, FileSpreadsheet, ChevronDown } from "lucide-react";

import SiteHeader from "@/components/marketing/SiteHeader";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import { LANDING_FAQ_ITEMS } from "@/lib/marketing/landing-content";
import { toPublicAppUrl } from "@/lib/public-app-url";
import { cn } from "@/lib/utils";

const VP = { once: true, amount: 0.15 } as const;
const landingSignupHref = toPublicAppUrl("/auth/signup");

type FlowPoint = {
    x: number;
    y: number;
};

type LightningSegment = {
    path: string;
    points: FlowPoint[];
};

function clampNumber(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function pointToPath(points: FlowPoint[]) {
    return points
        .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
        .join(" ");
}

function buildLightningPolyline(start: FlowPoint, end: FlowPoint, index: number) {
    const direction = end.x >= start.x ? 1 : -1;
    const deltaX = end.x - start.x;
    const deltaY = end.y - start.y;
    const bend = Math.max(22, Math.min(64, Math.abs(deltaX) * 0.24 + 10));
    const verticalNudge = 16 + index * 4;

    return [
        start,
        {
            x: start.x + deltaX * 0.16 + direction * (18 + index * 3),
            y: start.y + deltaY * 0.14 - verticalNudge,
        },
        {
            x: start.x + deltaX * 0.46 - direction * bend,
            y: start.y + deltaY * 0.5 + verticalNudge * (index % 2 === 0 ? 1 : -1),
        },
        {
            x: start.x + deltaX * 0.78 + direction * (24 - index * 2),
            y: start.y + deltaY * 0.82 - verticalNudge * 0.6,
        },
        end,
    ];
}

function interpolatePointOnPolyline(points: FlowPoint[], progress: number) {
    if (points.length === 0) {
        return { x: 0, y: 0 };
    }

    if (points.length === 1 || progress <= 0) {
        return points[0];
    }

    const segments = [];
    let totalLength = 0;

    for (let index = 0; index < points.length - 1; index += 1) {
        const start = points[index];
        const end = points[index + 1];
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        segments.push({ start, end, length });
        totalLength += length;
    }

    if (totalLength === 0) {
        return points[points.length - 1];
    }

    let target = clampNumber(progress, 0, 1) * totalLength;
    for (const segment of segments) {
        if (target <= segment.length) {
            const ratio = segment.length === 0 ? 0 : target / segment.length;
            return {
                x: segment.start.x + (segment.end.x - segment.start.x) * ratio,
                y: segment.start.y + (segment.end.y - segment.start.y) * ratio,
            };
        }
        target -= segment.length;
    }

    return points[points.length - 1];
}

export default function LandingPageClient() {
    const { scrollY } = useScroll();
    const heroOpacity = useTransform(scrollY, [0, 500], [1, 0]);
    const heroY = useTransform(scrollY, [0, 500], [0, 150]);
    const imageScale = useTransform(scrollY, [0, 1000], [1, 1.1]);

    return (
        <div className="bg-black text-white selection:bg-white selection:text-black">
            <SiteHeader />

            <main>
                {/* ════════════ CINEMATIC HERO ════════════ */}
                <section className="relative flex min-h-[92svh] flex-col items-center justify-center overflow-hidden pt-20 pb-0 md:min-h-[100vh] md:pt-24 md:pb-0">
                    {/* Abstract ambient backdrop */}
                    <div className="absolute inset-0 pointer-events-none">
                        <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-white/5 rounded-full blur-[120px] mix-blend-screen animate-pulse-ring" />
                        <div className="absolute bottom-1/4 right-1/4 w-[600px] h-[600px] bg-white/[0.03] rounded-full blur-[150px] mix-blend-screen" />
                        <div className="absolute inset-0 bg-mesh opacity-20 mix-blend-overlay pointer-events-none" />
                        <div className="absolute left-1/2 top-[58%] h-[22rem] w-[22rem] -translate-x-1/2 rounded-full bg-indigo-500/10 blur-[110px] sm:h-[28rem] sm:w-[28rem]" />
                        <div className="absolute left-1/2 top-[62%] h-40 w-[92vw] max-w-3xl -translate-x-1/2 rounded-full bg-gradient-to-r from-transparent via-white/8 to-transparent blur-[36px]" />
                        {/* A stark horizontal light ray replacing electric rail */}
                        <div className="absolute top-1/2 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent shadow-[0_0_20px_rgba(255,255,255,0.3)]" />
                    </div>

                    <motion.div 
                        style={{ opacity: heroOpacity, y: heroY }}
                        className="relative z-10 mx-auto mt-8 flex w-full max-w-5xl flex-col items-center gap-8 px-5 text-center sm:px-6 md:mt-10 md:gap-10"
                    >
                        <motion.div 
                            initial={{ opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1.5 px-4 text-xs font-semibold uppercase tracking-widest text-zinc-300 backdrop-blur-md"
                        >
                            <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                            </span>
                            AI Powered Lead Generation
                        </motion.div>

                        <motion.h1 
                            initial={{ opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                            className="text-4xl font-bold tracking-tighter text-white leading-[1.05] sm:text-5xl md:text-7xl lg:text-8xl"
                        >
                            Canlı Veriden. <br />
                            Satışa Hazır.
                        </motion.h1>

                        <motion.p 
                            initial={{ opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="max-w-xl text-base font-medium leading-relaxed text-zinc-400 sm:text-lg md:max-w-2xl md:text-xl"
                        >
                            Scraping, enrichment ve otomasyonu tek bir pürüzsüz akışta birleştirin.
                            Satış ekipleriniz için kusursuz pipeline'lar kurun.
                        </motion.p>

                        <motion.div 
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.8, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
                            className="mt-2 flex w-full max-w-sm flex-col items-center justify-center gap-3 sm:mt-4 sm:max-w-none sm:flex-row sm:gap-4"
                        >
                            <Link href={landingSignupHref} className="group relative inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-white px-8 py-4 text-sm font-bold text-black transition-all hover:scale-105 hover:bg-zinc-100 focus:outline-none sm:w-auto">
                                <span className="relative z-10 flex items-center gap-2">Ücretsiz Başla <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
                                <div className="absolute inset-0 z-0 bg-gradient-to-r from-transparent via-white/50 to-transparent -translate-x-full animate-[shimmer_2s_infinite]" />
                            </Link>
                            <Link href="/pricing" className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/20 bg-white/5 px-8 py-4 text-sm font-bold text-white backdrop-blur-md transition-all hover:border-white/40 hover:bg-white/10 sm:w-auto">
                                Tüm Özellikler
                            </Link>
                        </motion.div>
                    </motion.div>

                    {/* User requested removal of Dashboard Video/Image Reveal */}
                </section>

                {/* ════════════ STATS MARQUEE ════════════ */}
                <section className="relative overflow-hidden border-t border-white/5 bg-black py-5 md:py-7">
                    <div className="absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-black to-transparent pointer-events-none sm:w-16 md:w-24" />
                    <div className="absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-black to-transparent pointer-events-none sm:w-16 md:w-24" />
                    <div className="flex animate-[marquee_22s_linear_infinite] whitespace-nowrap w-max">
                        {[...Array(3)].map((_, dupe) => (
                            <div key={dupe} className="flex items-center gap-8 px-4 sm:gap-14 md:gap-20 md:px-8">
                                {[
                                    { value: "1M+",    label: "Leads Everyday",    color: "#818cf8" },
                                    { value: "120K+",  label: "Emails Verified",   color: "#34d399" },
                                    { value: "42K+",   label: "Active Users",      color: "#fbbf24" },
                                    { value: "7.5M+",  label: "CRM Syncs",         color: "#f472b6" },
                                ].map((stat) => (
                                    <div key={stat.label + dupe} className="flex items-center gap-3 sm:gap-4">
                                        <span className="text-2xl font-black tracking-tighter sm:text-3xl md:text-4xl" style={{ color: stat.color }}>{stat.value}</span>
                                        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500 sm:text-[11px] md:text-xs">{stat.label}</span>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </section>

                {/* ════════════ PLATFORM INTEGRATIONS ════════════ */}
                <section className="relative overflow-hidden border-y border-white/5 bg-black py-6 md:py-10">
                    <div className="absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-black to-transparent pointer-events-none sm:w-16 md:w-24" />
                    <div className="absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-black to-transparent pointer-events-none sm:w-16 md:w-24" />
                    <p className="mb-5 text-center text-[11px] font-bold uppercase tracking-[0.28em] text-zinc-600 md:mb-7">Entegrasyonlar</p>
                    <div className="flex animate-[marquee_35s_linear_infinite] whitespace-nowrap w-max">
                        {[...Array(2)].map((_, dupe) => (
                            <div key={dupe} className="flex items-end gap-7 px-4 sm:gap-10 sm:px-6 md:gap-14 md:px-8">
                                {[
                                    { name: "HubSpot",       file: "hubspot",      color: "#FF7A59" },
                                    { name: "Salesforce",    file: "salesforce",   color: "#00A1E0" },
                                    { name: "Google Sheets", file: "googlesheets", color: "#34A853" },
                                    { name: "Zapier",        file: "zapier",       color: "#FF4A00" },
                                    { name: "Make",          file: "make",         color: "#9B59B6" },
                                    { name: "Airtable",      file: "airtable",     color: "#FCB400" },
                                    { name: "Notion",        file: "notion",       color: "#CCCCCC" },
                                    { name: "Pipedrive",     file: "pipedrive",    color: "#26823B" },
                                ].map((integration) => (
                                    <div
                                        key={integration.name + dupe}
                                        className="flex flex-col items-center gap-2.5 opacity-65 transition-all duration-300 cursor-default group hover:opacity-100 sm:gap-3"
                                    >
                                        <img
                                            src={`/logos/${integration.file}.svg`}
                                            alt={integration.name}
                                            width={52}
                                            height={52}
                                            className="h-10 w-10 object-contain transition-transform duration-300 group-hover:scale-110 sm:h-11 sm:w-11 md:h-14 md:w-14"
                                        />
                                        <span
                                            className="whitespace-nowrap text-[10px] font-semibold tracking-[0.08em] sm:text-[11px] md:text-sm"
                                            style={{ color: integration.color }}
                                        >
                                            {integration.name}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </section>


                {/* ════════════ TESLA-STYLE FEATURE SLIDER ════════════ */}
                <TeslaFeatureSlider />
                <HowItWorksAlternatingStage />

                {/* ════════════ ELEGANT HOW IT WORKS ════════════ */}
                <section className="hidden py-32 relative bg-zinc-950 border-t border-white/5">
                    <div className="container mx-auto px-6">
                        <div className="text-center mb-24">
                            <h2 className="text-4xl md:text-5xl font-bold tracking-tighter text-white">Nasıl Çalışır?</h2>
                        </div>
                        <div className="grid md:grid-cols-3 gap-12 max-w-5xl mx-auto relative">
                           {/* Decorative line */}
                           <div className="hidden md:block absolute top-[20%] left-1/4 right-1/4 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                           
                           {[
                               { step: "01", title: "Arama Tanımlayın", desc: "Şehir, Kategori ve filtrelerinizi seçerek yeni bir tarama başlatın." },
                               { step: "02", title: "Zenginleşmeyi Bekleyin", desc: "Sistem verileri çekerken arka planda eksik e-postaları arar." },
                               { step: "03", title: "Aksiyona Geçin", desc: "Satışa hazır listeyi platform üzerinden CRM'inize bağlayın." },
                           ].map((s, i) => (
                                <motion.div 
                                    key={s.step} 
                                    initial={{ opacity: 0, y: 30 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={VP}
                                    transition={{ delay: i * 0.15 }}
                                    className="relative z-10 text-center"
                                >
                                    <div className="h-16 w-16 mx-auto bg-zinc-900 border border-white/10 rounded-2xl flex items-center justify-center text-xl font-bold text-white mb-6 shadow-xl relative backdrop-blur-md">
                                        <div className="absolute inset-0 rounded-2xl bg-white/5 opacity-0 hover:opacity-100 transition-opacity" />
                                        {s.step}
                                    </div>
                                    <h3 className="text-xl font-semibold text-white mb-3">{s.title}</h3>
                                    <p className="text-zinc-500 text-sm leading-relaxed max-w-xs mx-auto">{s.desc}</p>
                                </motion.div>
                           ))}
                        </div>
                    </div>
                </section>

                {/* ════════════ CTA HERO ════════════ */}
                <SolutionsShowcaseSlider />

                <section className="relative flex items-center justify-center overflow-hidden border-t border-white/5 bg-black py-24 md:py-40">
                    <div className="absolute inset-0 bg-mesh opacity-[0.15] mix-blend-overlay" />
                    <div className="absolute w-[800px] h-[800px] bg-white/[0.03] rounded-full blur-[100px] animate-pulse-ring pointer-events-none" />

                    <div className="relative z-10 flex flex-col items-center gap-6 px-5 text-center sm:px-6 md:gap-8">
                        <h2 className="text-4xl font-bold tracking-tighter text-white sm:text-5xl md:text-7xl">Zaman kaybetmeyin.</h2>
                        <p className="max-w-xl text-base text-zinc-400 sm:text-lg md:text-xl">
                            Binlerce satış temsilcisi ve ajans 50 kredi ile platformu keşfetti. 
                            Kredi kartı gerekmez.
                        </p>
                        <Link href={landingSignupHref} className="mt-4 group relative inline-flex items-center justify-center overflow-hidden rounded-full bg-white px-10 py-5 text-base font-bold text-black transition-transform hover:scale-105">
                            <span className="relative z-10">Şimdi Ücretsiz Başla</span>
                            <div className="absolute inset-0 bg-zinc-200/50 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </Link>
                    </div>
                </section>

                {/* ════════════ MINIMAL FAQ ════════════ */}
                <HomeFaqGridSection />
                <section className="hidden py-32 bg-zinc-950 border-t border-white/5">
                    <div className="container mx-auto px-6 max-w-3xl">
                        <h2 className="text-3xl font-bold text-white mb-12 text-center">Sıkça Sorulan Sorular</h2>
                        <div className="space-y-4">
                            {LANDING_FAQ_ITEMS.map((faq, i) => (
                                <FaqItem key={faq.id} faq={faq} index={i} />
                            ))}
                        </div>
                    </div>
                </section>

            </main>

            <MarketingFooter />
        </div>
    );
}

// Simple internal FAQ component for smooth expanding
function FaqItem({ faq, index }: { faq: typeof LANDING_FAQ_ITEMS[0], index: number }) {
    const [open, setOpen] = useState(index === 0);
    return (
        <motion.div 
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VP}
            transition={{ delay: index * 0.1 }}
            className="border-b border-white/10"
        >
            <button 
                onClick={() => setOpen(!open)}
                className="flex w-full items-center justify-between py-6 text-left"
            >
                <span className="text-lg font-medium text-zinc-200">{faq.question}</span>
                <ChevronDown className={cn("h-5 w-5 text-zinc-500 transition-transform duration-300", open && "rotate-180")} />
            </button>
            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                    >
                        <p className="pb-6 text-zinc-400 text-sm leading-relaxed pr-8">{faq.answer}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}

// ════════════ TESLA-STYLE FEATURE SLIDER ════════════
const SOLUTION_SHOWCASE_SLIDES = [
    {
        id: "solution-sales",
        eyebrow: "Sales teams",
        title: "B2B pipeline'i\nhizli doldur.",
        description: "Segmenti sec, canli isletmeleri bul ve satis ekibine hazir listeyi dakikalar icinde indir.",
        metric: "4x daha hizli lead sourcing",
        image: "https://images.unsplash.com/photo-1552664730-d307ca884978?w=2560&q=90&auto=format&fit=crop",
        chip: "Sales teams",
        icon: Users,
    },
    {
        id: "solution-agencies",
        eyebrow: "Agencies",
        title: "Musteri teslimlerini\ntek akista topla.",
        description: "Ajans ekipleri icin sehir bazli listeyi, email enrichment'i ve export ciktilarini tek sahnede toparla.",
        metric: "72% daha kisa teslim suresi",
        image: "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=2560&q=90&auto=format&fit=crop",
        chip: "Agencies",
        icon: Building2,
    },
    {
        id: "solution-founders",
        eyebrow: "Founders",
        title: "Ilk hedef listeyi\nmanuel is olmadan kur.",
        description: "Yeni cikan ekipler icin arastirma yuku azalir; ilk lead listesi ayni gun olusur.",
        metric: "Ayni gun ilk liste",
        image: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=2560&q=90&auto=format&fit=crop",
        chip: "Founders",
        icon: Rocket,
    },
    {
        id: "solution-growth",
        eyebrow: "Growth marketers",
        title: "Sinyalleri gor,\nsegmentleri hizla cevir.",
        description: "Growth ekipleri icin kampanya oncesi temiz veri, daha net segment ve daha hizli aktivasyon akisi kur.",
        metric: "Daha sik segment deneyi",
        image: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=2560&q=90&auto=format&fit=crop",
        chip: "Growth",
        icon: TrendingUp,
    },
] as const;

function SolutionsShowcaseSlider() {
    const [current, setCurrent] = useState(0);
    const [paused, setPaused] = useState(false);
    const total = SOLUTION_SHOWCASE_SLIDES.length;

    const syncHashToSlide = useCallback(() => {
        if (typeof window === "undefined") {
            return;
        }

        const hash = window.location.hash.replace("#", "");
        const targetIndex = SOLUTION_SHOWCASE_SLIDES.findIndex((item) => item.id === hash);

        if (targetIndex === -1) {
            return;
        }

        setCurrent(targetIndex);
        window.requestAnimationFrame(() => {
            document.getElementById("solutions")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    }, []);

    useEffect(() => {
        if (paused) return;
        const interval = setInterval(() => {
            setCurrent((prev) => (prev + 1) % total);
        }, 6500);
        return () => clearInterval(interval);
    }, [paused, total]);

    useEffect(() => {
        syncHashToSlide();
        window.addEventListener("hashchange", syncHashToSlide);
        return () => window.removeEventListener("hashchange", syncHashToSlide);
    }, [syncHashToSlide]);

    const slide = SOLUTION_SHOWCASE_SLIDES[current];
    const Icon = slide.icon;

    return (
        <section
            id="solutions"
            className="relative isolate min-h-[520px] overflow-hidden border-t border-white/5 bg-black sm:min-h-[580px] md:min-h-[680px]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
        >
            {SOLUTION_SHOWCASE_SLIDES.map((item) => (
                <span
                    key={item.id}
                    id={item.id}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
                />
            ))}
            <AnimatePresence mode="wait">
                <motion.div
                    key={slide.id}
                    initial={{ opacity: 0, scale: 1.03 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.985 }}
                    transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0"
                >
                    <img
                        src={slide.image}
                        alt={slide.title}
                        className="absolute inset-0 h-full w-full object-cover"
                        draggable={false}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/70 to-black/10" />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/25 to-transparent" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,rgba(255,255,255,0.18),transparent_32%)]" />
                </motion.div>
            </AnimatePresence>

            <div className="relative z-10 mx-auto flex min-h-[520px] max-w-7xl flex-col justify-end px-5 pb-20 pt-24 sm:min-h-[580px] sm:px-6 sm:pb-24 md:min-h-[680px] md:px-10 md:pb-16 md:pt-24">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={slide.id + "-content"}
                        initial={{ opacity: 0, y: 28 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -18 }}
                        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                        className="max-w-xl sm:max-w-2xl"
                    >
                        <div className="mb-5 flex flex-wrap items-center gap-3">
                            <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-black/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-200 backdrop-blur-md">
                                <Icon className="h-3.5 w-3.5" />
                                {slide.eyebrow}
                            </span>
                            <span className="rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-300">
                                {slide.metric}
                            </span>
                        </div>

                        <h2 className="max-w-[10ch] whitespace-pre-line text-[2.4rem] font-bold leading-[0.94] tracking-[-0.05em] text-white drop-shadow-[0_8px_40px_rgba(0,0,0,0.75)] sm:max-w-none sm:text-5xl md:text-7xl">
                            {slide.title}
                        </h2>
                        <p className="mt-4 max-w-lg text-sm leading-6 text-zinc-200/90 sm:mt-5 sm:max-w-xl sm:text-base sm:leading-7 md:text-xl md:leading-8">
                            {slide.description}
                        </p>

                        <div className="mt-6 flex w-full max-w-sm flex-col gap-3 sm:mt-8 sm:max-w-none sm:flex-row sm:flex-wrap">
                            <Link
                                href={landingSignupHref}
                                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-8 py-4 text-sm font-bold text-black transition-all hover:scale-[1.02] hover:bg-zinc-100 sm:w-auto"
                            >
                                Ucretsiz dene
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                            <Link
                                href="/pricing"
                                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-black/25 px-8 py-4 text-sm font-bold text-white backdrop-blur-md transition hover:bg-white/[0.08] sm:w-auto"
                            >
                                Fiyatlandirmayi gor
                            </Link>
                        </div>

                        <div className="mt-8 flex flex-wrap gap-3">
                            {["Canli veri", "Temiz segment", slide.chip].map((item) => (
                                <span
                                    key={item}
                                    className="rounded-full border border-white/10 bg-black/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-200"
                                >
                                    {item}
                                </span>
                            ))}
                        </div>
                    </motion.div>
                </AnimatePresence>
            </div>

            <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 sm:bottom-8 sm:gap-4 md:bottom-10 md:left-auto md:right-10 md:translate-x-0">
                <button
                    type="button"
                    onClick={() => setCurrent((prev) => (prev - 1 + total) % total)}
                    aria-label="Onceki cozum"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/30 text-white backdrop-blur-md transition hover:bg-white/[0.12]"
                >
                    <ArrowRight className="h-4 w-4 rotate-180" />
                </button>

                <div className="flex items-center gap-2">
                    {SOLUTION_SHOWCASE_SLIDES.map((item, index) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setCurrent(index)}
                            aria-label={`Cozum ${index + 1}`}
                            className={cn(
                                "rounded-full transition-all duration-300",
                                index === current ? "h-2 w-10 bg-white" : "h-2 w-2 bg-white/40 hover:bg-white/70"
                            )}
                        />
                    ))}
                </div>
            </div>
        </section>
    );
}

function HomeFaqGridSection() {
    return (
        <section className="border-t border-white/5 bg-zinc-950 py-20 md:py-28">
            <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
                <div className="mb-10 flex flex-col gap-4 md:mb-12 md:flex-row md:items-end md:justify-between md:gap-5">
                    <div className="max-w-2xl">
                        <h2 className="text-3xl font-bold tracking-[-0.03em] text-white md:text-5xl">Sikca Sorulan Sorular</h2>
                        <p className="mt-4 text-base leading-8 text-zinc-400 md:text-lg">
                            En cok sorulan urun sorularini ana sayfada hizlica oku. Tum detayli liste yine FAQ sayfasinda kalmaya devam ediyor.
                        </p>
                    </div>
                    <Link
                        href="/sss"
                        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
                    >
                        Tum sorular
                        <ArrowRight className="h-4 w-4" />
                    </Link>
                </div>

                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {LANDING_FAQ_ITEMS.map((faq, i) => (
                        <motion.article
                            key={faq.id}
                            initial={{ opacity: 0, y: 18 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={VP}
                            transition={{ delay: i * 0.06, duration: 0.45 }}
                            className="rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02))] p-6 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.25)]"
                        >
                            <div className="mb-4 inline-flex rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                                FAQ
                            </div>
                            <h3 className="text-xl font-semibold tracking-[-0.03em] text-white">
                                {faq.question}
                            </h3>
                            <p className="mt-4 text-sm leading-7 text-zinc-400">
                                {faq.answer}
                            </p>
                        </motion.article>
                    ))}
                </div>
            </div>
        </section>
    );
}

const HOW_IT_WORKS_STAGE_ITEMS = [
    {
        step: "01",
        eyebrow: "Canlı kaynak",
        title: "Aramayı başlat",
        description: "Şehir ve kategori gir. Sistem canlı kaynağa anında dokunsun.",
        icon: Map,
        accent: "from-indigo-500/30 via-cyan-400/12 to-transparent",
        metric: "312 taze kayıt",
        preview: [
            ["Sorgu", "Restoran · İstanbul"],
            ["Tarama", "Harita + web"],
            ["Durum", "Canlı akış"],
        ],
    },
    {
        step: "02",
        eyebrow: "Enrichment",
        title: "Kaydı temizle",
        description: "Email, site ve kalite sinyalleri tek kayıtta sessizce toparlansın.",
        icon: Database,
        accent: "from-emerald-500/30 via-teal-400/12 to-transparent",
        metric: "91/100 kalite",
        preview: [
            ["Email", "4 doğrulandı"],
            ["Website", "Aktif bulundu"],
            ["Skor", "Yüksek öncelik"],
        ],
    },
    {
        step: "03",
        eyebrow: "CRM handoff",
        title: "Teslime yolla",
        description: "Temiz liste CRM ve operasyon aracına kırılmadan aksın.",
        icon: Rocket,
        accent: "from-amber-500/28 via-orange-400/12 to-transparent",
        metric: "2 tıkta export",
        preview: [
            ["Format", "HubSpot · CSV"],
            ["Teslim", "Ekibe paylaşıldı"],
            ["Durum", "CRM'ye hazır"],
        ],
    },
] as const;

function HowItWorksStage() {
    const railRef = useRef<HTMLDivElement | null>(null);

    const scrollSlides = (direction: 1 | -1) => {
        const rail = railRef.current;
        if (!rail) return;

        rail.scrollBy({
            left: direction * Math.max(rail.clientWidth * 0.82, 280),
            behavior: "smooth",
        });
    };

    return (
        <section className="relative overflow-hidden border-t border-white/5 bg-[#05070b] py-20 md:py-28">
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute left-[8%] top-20 h-64 w-64 rounded-full bg-indigo-500/10 blur-[110px]" />
                <div className="absolute bottom-10 right-[8%] h-72 w-72 rounded-full bg-cyan-400/8 blur-[130px]" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.05),transparent_34%)]" />
            </div>

            <div className="relative mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
                <motion.div
                    initial={{ opacity: 0, y: 28 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={VP}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="mb-10 flex flex-col gap-6 md:mb-12 md:flex-row md:items-end md:justify-between"
                >
                    <div className="max-w-2xl">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-300 backdrop-blur-md">
                            Nasıl çalışır
                        </span>
                        <h2 className="mt-5 text-4xl font-semibold tracking-[-0.04em] text-white md:text-6xl">
                            Üç kısa slide.
                            <br />
                            Tek net akış.
                        </h2>
                        <p className="mt-4 max-w-xl text-base leading-8 text-zinc-400 md:text-lg">
                            Yana kaydır ve bir lead'in aramadan teslimata nasıl döndüğünü tek bakışta gör.
                        </p>
                    </div>

                    <div className="flex items-center gap-3">
                        <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400 md:inline-flex">
                            Slide gibi ilerler
                        </span>
                        <button
                            type="button"
                            onClick={() => scrollSlides(-1)}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white transition hover:bg-white/[0.1]"
                            aria-label="Önceki slide"
                        >
                            <ArrowRight className="h-4 w-4 rotate-180" />
                        </button>
                        <button
                            type="button"
                            onClick={() => scrollSlides(1)}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white transition hover:bg-white/[0.1]"
                            aria-label="Sonraki slide"
                        >
                            <ArrowRight className="h-4 w-4" />
                        </button>
                    </div>
                </motion.div>

                <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-16 bg-gradient-to-r from-[#05070b] to-transparent lg:block" />
                    <div className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-16 bg-gradient-to-l from-[#05070b] to-transparent lg:block" />

                    <div
                        ref={railRef}
                        className="no-scrollbar flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4"
                    >
                        {HOW_IT_WORKS_STAGE_ITEMS.map((item, index) => {
                            const Icon = item.icon;

                            return (
                                <motion.article
                                    key={item.step}
                                    initial={{ opacity: 0, y: 28 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={VP}
                                    transition={{ delay: index * 0.12, duration: 0.55 }}
                                    whileHover={{ y: -6, scale: 1.01 }}
                                    className="group relative flex min-h-[32rem] min-w-[86vw] snap-center flex-col overflow-hidden rounded-[32px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.07),rgba(255,255,255,0.02))] p-6 shadow-[0_30px_90px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:min-w-[30rem] md:p-7 lg:min-w-[24rem] xl:min-w-[25.5rem]"
                                >
                                    <div className={`absolute inset-0 bg-gradient-to-br ${item.accent}`} />
                                    <div className="absolute -right-8 top-4 text-[7rem] font-semibold tracking-[-0.06em] text-white/[0.05]">
                                        {item.step}
                                    </div>

                                    <div className="relative flex h-full flex-col">
                                        <div className="flex items-center justify-between">
                                            <span className="rounded-full border border-white/10 bg-white/[0.08] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-200">
                                                {item.step}
                                            </span>
                                            <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                                {item.metric}
                                            </span>
                                        </div>

                                        <div className="mt-10 inline-flex h-14 w-14 items-center justify-center rounded-[22px] border border-white/12 bg-white/[0.08] text-white shadow-[0_12px_36px_rgba(255,255,255,0.08)]">
                                            <Icon className="h-6 w-6" />
                                        </div>

                                        <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                            {item.eyebrow}
                                        </p>
                                        <h3 className="mt-2 text-[2rem] font-semibold tracking-[-0.04em] text-white">
                                            {item.title}
                                        </h3>
                                        <p className="mt-3 max-w-sm text-sm leading-7 text-zinc-300/90">
                                            {item.description}
                                        </p>

                                        <div className="mt-auto pt-8">
                                            <div className="relative overflow-hidden rounded-[26px] border border-white/10 bg-black/35 p-4 backdrop-blur-md">
                                                <motion.div
                                                    className="absolute left-[-35%] top-0 h-full w-24 bg-gradient-to-r from-transparent via-white/18 to-transparent"
                                                    animate={{ x: ["0%", "360%"] }}
                                                    transition={{ duration: 4.8 + index, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
                                                />
                                                <div className="relative flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                                                    <span>Ön izleme</span>
                                                    <span>{item.eyebrow}</span>
                                                </div>

                                                <div className="relative mt-4 space-y-3">
                                                    {item.preview.map(([label, value]) => (
                                                        <div
                                                            key={label}
                                                            className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-white/[0.04] px-3 py-2.5 text-sm"
                                                        >
                                                            <span className="text-zinc-400">{label}</span>
                                                            <span className="font-medium text-white">{value}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </motion.article>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}

function HowItWorksAlternatingStage() {
    const sectionRef = useRef<HTMLElement | null>(null);
    const flowRef = useRef<HTMLDivElement | null>(null);
    const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
    const [sectionProgress, setSectionProgress] = useState(0);
    const [flowLayout, setFlowLayout] = useState<{
        width: number;
        height: number;
        rowCenters: number[];
        rowSizes: Array<{ width: number; height: number }>;
    }>({
        width: 0,
        height: 0,
        rowCenters: [],
        rowSizes: [],
    });

    const { scrollYProgress } = useScroll({
        target: sectionRef,
        offset: ["start 0.82", "end 0.3"],
    });

    const items = [
        {
            step: "01",
            eyebrow: "Canli kaynak",
            title: "Aramayi baslat",
            description: "Sehir ve kategori gir. Sistem kaynaga aninda dokunsun.",
            metric: "312 taze kayit",
            sideTitle: "Kaynakla ilk temas",
            sideText: "Tarama bekletmeden baslar. Kullanici ilk anda hareketi hisseder.",
            accent: "from-indigo-500/28 via-cyan-400/12 to-transparent",
            icon: Map,
            preview: [
                ["Sorgu", "Restoran · Istanbul"],
                ["Tarama", "Harita + web"],
                ["Durum", "Canli akis"],
            ],
        },
        {
            step: "02",
            eyebrow: "Enrichment",
            title: "Kaydi temizle",
            description: "Email, site ve kalite sinyalleri tek kayitta toparlansin.",
            metric: "91/100 kalite",
            sideTitle: "Arka planda toparlanir",
            sideText: "Kullanici islem yukunu gormez. Sadece temizlenen sonucu gorur.",
            accent: "from-emerald-500/28 via-teal-400/12 to-transparent",
            icon: Database,
            preview: [
                ["Email", "4 dogrulandi"],
                ["Website", "Aktif bulundu"],
                ["Skor", "Yuksek oncelik"],
            ],
        },
        {
            step: "03",
            eyebrow: "CRM handoff",
            title: "Teslime yolla",
            description: "Temiz liste CRM ve operasyon aracina kirilmadan aksin.",
            metric: "2 tikta export",
            sideTitle: "Teslim kirilmaz",
            sideText: "Son cikti ekibe ya da CRM'e temiz ve okunur bicimde iner.",
            accent: "from-amber-500/24 via-orange-400/12 to-transparent",
            icon: Rocket,
            preview: [
                ["Format", "HubSpot · CSV"],
                ["Teslim", "Ekibe paylasildi"],
                ["Durum", "CRM'ye hazir"],
            ],
        },
    ] as const;

    useEffect(() => {
        const unsubscribe = scrollYProgress.on("change", (latest) => {
            setSectionProgress(clampNumber(latest, 0, 1));
        });

        return () => unsubscribe();
    }, [scrollYProgress]);

    useEffect(() => {
        const measure = () => {
            const flowElement = flowRef.current;
            if (!flowElement) {
                return;
            }

            const flowRect = flowElement.getBoundingClientRect();
            const rowCenters: number[] = [];
            const rowSizes: Array<{ width: number; height: number }> = [];

            rowRefs.current.forEach((rowElement) => {
                if (!rowElement) {
                    return;
                }

                const rowRect = rowElement.getBoundingClientRect();
                rowCenters.push(rowRect.top - flowRect.top + rowRect.height / 2);
                rowSizes.push({ width: rowRect.width, height: rowRect.height });
            });

            setFlowLayout({
                width: flowRect.width,
                height: flowRect.height,
                rowCenters,
                rowSizes,
            });
        };

        measure();

        const resizeObserver = new ResizeObserver(() => {
            measure();
        });

        if (flowRef.current) {
            resizeObserver.observe(flowRef.current);
        }

        rowRefs.current.forEach((rowElement) => {
            if (rowElement) {
                resizeObserver.observe(rowElement);
            }
        });

        window.addEventListener("resize", measure);
        return () => {
            resizeObserver.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, []);

    const normalizedProgress = clampNumber((sectionProgress - 0.04) / 0.92, 0, 1);
    const rowSpan = 1 / items.length;
    const spinePoints =
        flowLayout.rowCenters.length > 0
            ? [
                  { x: flowLayout.width / 2, y: 28 },
                  { x: flowLayout.width / 2 - 22, y: Math.max(56, flowLayout.rowCenters[0] - 74) },
                  { x: flowLayout.width / 2 + 16, y: flowLayout.rowCenters[0] + 8 },
                  { x: flowLayout.width / 2 - 18, y: flowLayout.rowCenters[1] - 12 },
                  { x: flowLayout.width / 2 + 20, y: flowLayout.rowCenters[1] + 14 },
                  { x: flowLayout.width / 2 - 16, y: flowLayout.rowCenters[2] - 10 },
                  { x: flowLayout.width / 2 + 10, y: Math.min(flowLayout.height - 24, flowLayout.rowCenters[2] + 40) },
                  { x: flowLayout.width / 2, y: Math.max(flowLayout.height - 28, 32) },
              ]
            : [];
    const spinePath = spinePoints.length > 0 ? pointToPath(spinePoints) : "";
    const spineTip = spinePoints.length > 0 ? interpolatePointOnPolyline(spinePoints, normalizedProgress) : null;
    const mobileSpinePoints =
        flowLayout.rowCenters.length > 0
            ? [
                  { x: 18, y: 22 },
                  ...flowLayout.rowCenters.flatMap((centerY, index) => [
                      { x: index % 2 === 0 ? 16 : 24, y: Math.max(34, centerY - 34) },
                      { x: index % 2 === 0 ? 24 : 16, y: centerY + 8 },
                  ]),
                  { x: 20, y: Math.max(flowLayout.height - 24, 36) },
              ]
            : [];
    const mobileSpinePath = mobileSpinePoints.length > 0 ? pointToPath(mobileSpinePoints) : "";
    const mobileSpineTip =
        mobileSpinePoints.length > 0 ? interpolatePointOnPolyline(mobileSpinePoints, normalizedProgress) : null;

    return (
        <section ref={sectionRef} className="relative overflow-hidden border-t border-white/5 bg-[#05070b] py-12 md:py-28">
            <div className="absolute inset-0 pointer-events-none">
                <div className="absolute left-[10%] top-20 h-64 w-64 rounded-full bg-indigo-500/10 blur-[110px]" />
                <div className="absolute bottom-10 right-[8%] h-72 w-72 rounded-full bg-cyan-400/8 blur-[130px]" />
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.05),transparent_34%)]" />
                <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent lg:hidden" />
            </div>

            <div className="relative mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
                <motion.div
                    initial={{ opacity: 0, y: 28 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={VP}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="mb-6 max-w-2xl md:mb-14"
                >
                    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-zinc-300 backdrop-blur-md">
                        Nasil calisir
                    </span>
                    <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-4xl md:mt-5 md:text-6xl">
                        Asagi akarken
                        <br />
                        akis net kalsin.
                    </h2>
                    <p className="mt-4 max-w-xl text-sm leading-7 text-zinc-400 sm:text-base md:text-lg">
                        Uc adimi ferah bir sag-sol ritimle gosteriyoruz. Kartlar nefes aliyor, akis okunur kaliyor.
                    </p>
                </motion.div>

                <div ref={flowRef} className="relative">
                    {mobileSpinePath ? (
                        <div className="pointer-events-none absolute bottom-0 left-0 top-0 w-11 lg:hidden">
                            <svg
                                className="h-full w-full overflow-visible"
                                viewBox={`0 0 40 ${Math.max(flowLayout.height, 1)}`}
                                fill="none"
                            >
                                <defs>
                                    <linearGradient id="mobile-flow-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                        <stop offset="0%" stopColor="rgba(129,140,248,0.18)" />
                                        <stop offset="38%" stopColor="rgba(56,189,248,0.95)" />
                                        <stop offset="100%" stopColor="rgba(245,158,11,0.8)" />
                                    </linearGradient>
                                </defs>
                                <path
                                    d={mobileSpinePath}
                                    stroke="rgba(255,255,255,0.08)"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                                <motion.path
                                    d={mobileSpinePath}
                                    stroke="rgba(125,211,252,0.2)"
                                    strokeWidth="14"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    style={{ pathLength: normalizedProgress, opacity: normalizedProgress > 0 ? 0.9 : 0 }}
                                />
                                <motion.path
                                    d={mobileSpinePath}
                                    stroke="url(#mobile-flow-gradient)"
                                    strokeWidth="3"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    style={{ pathLength: normalizedProgress }}
                                />
                                {flowLayout.rowCenters.map((centerY, index) => {
                                    const checkpoint = index / Math.max(flowLayout.rowCenters.length - 1, 1);
                                    const active = normalizedProgress >= checkpoint;
                                    return (
                                        <g key={`mobile-checkpoint-${index}`}>
                                            <circle cx="20" cy={centerY} r={active ? 6 : 4} fill={active ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.22)"} />
                                            <circle cx="20" cy={centerY} r={active ? 15 : 10} fill={active ? "rgba(56,189,248,0.12)" : "rgba(255,255,255,0.04)"} />
                                        </g>
                                    );
                                })}
                            </svg>

                            {mobileSpineTip ? (
                                <div
                                    className="absolute -translate-x-1/2 -translate-y-1/2"
                                    style={{ left: mobileSpineTip.x, top: mobileSpineTip.y }}
                                >
                                    <div className="absolute inset-0 rounded-full bg-cyan-300/40 blur-[16px]" />
                                    <svg
                                        viewBox="0 0 24 24"
                                        className="relative h-7 w-7 drop-shadow-[0_0_18px_rgba(103,232,249,0.82)]"
                                        fill="none"
                                    >
                                        <path
                                            d="M13.7 1.9L4.6 13h5.5l-1.2 9.1 10.5-12.4h-5.9l.2-7.8Z"
                                            fill="rgba(248,250,252,0.98)"
                                            stroke="rgba(103,232,249,0.9)"
                                            strokeWidth="0.9"
                                            strokeLinejoin="round"
                                        />
                                    </svg>
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {spinePath ? (
                        <div className="pointer-events-none absolute inset-0 hidden lg:block">
                            <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${Math.max(flowLayout.width, 1)} ${Math.max(flowLayout.height, 1)}`} fill="none">
                                <defs>
                                    <linearGradient id="flow-spine-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
                                        <stop offset="0%" stopColor="rgba(129,140,248,0.15)" />
                                        <stop offset="28%" stopColor="rgba(56,189,248,0.78)" />
                                        <stop offset="68%" stopColor="rgba(255,255,255,0.9)" />
                                        <stop offset="100%" stopColor="rgba(245,158,11,0.8)" />
                                    </linearGradient>
                                </defs>
                                <path
                                    d={spinePath}
                                    stroke="rgba(255,255,255,0.08)"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                                <motion.path
                                    d={spinePath}
                                    stroke="rgba(125,211,252,0.28)"
                                    strokeWidth="18"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    style={{ pathLength: normalizedProgress, opacity: normalizedProgress > 0 ? 0.9 : 0 }}
                                />
                                <motion.path
                                    d={spinePath}
                                    stroke="url(#flow-spine-gradient)"
                                    strokeWidth="3.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    style={{ pathLength: normalizedProgress }}
                                />
                                {flowLayout.rowCenters.map((centerY, index) => {
                                    const checkpoint = index / Math.max(flowLayout.rowCenters.length - 1, 1);
                                    const active = normalizedProgress >= checkpoint;
                                    return (
                                        <g key={`checkpoint-${index}`}>
                                            <circle
                                                cx={flowLayout.width / 2}
                                                cy={centerY}
                                                r={active ? 10 : 6}
                                                fill={active ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.25)"}
                                            />
                                            <circle
                                                cx={flowLayout.width / 2}
                                                cy={centerY}
                                                r={active ? 24 : 14}
                                                fill={active ? "rgba(56,189,248,0.16)" : "rgba(255,255,255,0.05)"}
                                            />
                                        </g>
                                    );
                                })}
                            </svg>

                            {spineTip ? (
                                <div
                                    className="absolute -translate-x-1/2 -translate-y-1/2"
                                    style={{ left: spineTip.x, top: spineTip.y }}
                                >
                                    <div className="absolute inset-0 rounded-full bg-cyan-300/45 blur-[24px]" />
                                    <div className="absolute inset-0 rounded-full bg-white/60 blur-[10px]" />
                                    <svg
                                        viewBox="0 0 24 24"
                                        className="relative h-9 w-9 drop-shadow-[0_0_18px_rgba(103,232,249,0.92)]"
                                        fill="none"
                                    >
                                        <path
                                            d="M13.7 1.9L4.6 13h5.5l-1.2 9.1 10.5-12.4h-5.9l.2-7.8Z"
                                            fill="rgba(248,250,252,0.98)"
                                            stroke="rgba(103,232,249,0.9)"
                                            strokeWidth="0.9"
                                            strokeLinejoin="round"
                                        />
                                    </svg>
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    <div className="relative space-y-4 pl-10 sm:pl-12 lg:pl-0 md:space-y-8">
                        {items.map((item, index) => {
                            const Icon = item.icon;
                            const isRight = index % 2 === 1;
                            const rowSize = flowLayout.rowSizes[index] || { width: 1000, height: 320 };
                            const connectorPoints = buildLightningPolyline(
                                {
                                    x: rowSize.width * (isRight ? 0.26 : 0.74),
                                    y: rowSize.height * 0.48,
                                },
                                {
                                    x: rowSize.width * (isRight ? 0.76 : 0.24),
                                    y: rowSize.height * 0.5,
                                },
                                index
                            );
                            const connectorPath = pointToPath(connectorPoints);
                            const rowProgress = clampNumber((normalizedProgress - index * rowSpan) / rowSpan, 0, 1);
                            const rowTip = interpolatePointOnPolyline(connectorPoints, rowProgress);
                            const sourceActive = rowProgress > 0.08;
                            const targetActive = rowProgress > 0.82;

                            return (
                                <motion.div
                                    key={item.step}
                                    ref={(element) => {
                                        rowRefs.current[index] = element;
                                    }}
                                    initial={{ opacity: 0, y: 28 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={VP}
                                    transition={{ delay: index * 0.1, duration: 0.55 }}
                                    className="relative grid gap-4 lg:grid-cols-2 lg:gap-10"
                                >
                                    {rowProgress > 0 ? (
                                        <div className="pointer-events-none absolute inset-0 hidden lg:block">
                                            <svg
                                                className="h-full w-full overflow-visible"
                                                viewBox={`0 0 ${Math.max(rowSize.width, 1)} ${Math.max(rowSize.height, 1)}`}
                                                fill="none"
                                            >
                                                <defs>
                                                    <linearGradient id={`row-lightning-${index}`} x1="0%" y1="0%" x2="100%" y2="0%">
                                                        <stop offset="0%" stopColor="rgba(255,255,255,0.96)" />
                                                        <stop offset="45%" stopColor="rgba(103,232,249,0.9)" />
                                                        <stop offset="100%" stopColor="rgba(129,140,248,0.86)" />
                                                    </linearGradient>
                                                </defs>
                                                <path
                                                    d={connectorPath}
                                                    stroke="rgba(255,255,255,0.06)"
                                                    strokeWidth="2"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                />
                                                <motion.path
                                                    d={connectorPath}
                                                    stroke="rgba(125,211,252,0.22)"
                                                    strokeWidth="16"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    style={{ pathLength: rowProgress, opacity: rowProgress > 0 ? 0.95 : 0 }}
                                                />
                                                <motion.path
                                                    d={connectorPath}
                                                    stroke={`url(#row-lightning-${index})`}
                                                    strokeWidth="3.5"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    style={{ pathLength: rowProgress }}
                                                />
                                            </svg>

                                            <div
                                                className="absolute -translate-x-1/2 -translate-y-1/2"
                                                style={{ left: rowTip.x, top: rowTip.y }}
                                            >
                                                <div className="absolute inset-0 rounded-full bg-cyan-300/35 blur-[20px]" />
                                                <svg
                                                    viewBox="0 0 24 24"
                                                    className="relative h-7 w-7 drop-shadow-[0_0_18px_rgba(103,232,249,0.88)]"
                                                    fill="none"
                                                >
                                                    <path
                                                        d="M13.4 2.1L5.3 12.2h4.8L8.9 22l9.7-11.3h-5.4l.2-8.6Z"
                                                        fill="rgba(248,250,252,0.98)"
                                                        stroke="rgba(103,232,249,0.95)"
                                                        strokeWidth="0.9"
                                                        strokeLinejoin="round"
                                                    />
                                                </svg>
                                            </div>
                                        </div>
                                    ) : null}

                                    <div className={cn("hidden lg:flex", isRight ? "order-2 items-center pl-6" : "order-1 items-center justify-end pr-6")}>
                                        <div
                                            className={cn(
                                                "max-w-xs rounded-[24px] border border-white/8 bg-white/[0.03] px-5 py-5 backdrop-blur-sm transition-all duration-500",
                                                isRight ? "text-left" : "text-right",
                                                targetActive && "border-cyan-300/35 bg-cyan-300/10 shadow-[0_0_42px_rgba(34,211,238,0.14)]"
                                            )}
                                        >
                                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                                                Kucuk not
                                            </p>
                                            <h3 className="mt-3 text-xl font-semibold tracking-[-0.03em] text-white">
                                                {item.sideTitle}
                                            </h3>
                                            <p className="mt-3 text-sm leading-7 text-zinc-400">
                                                {item.sideText}
                                            </p>
                                        </div>
                                    </div>

                                    <motion.article
                                        whileHover={{ y: -6 }}
                                        className={cn(
                                            "group relative overflow-hidden rounded-[26px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.07),rgba(255,255,255,0.02))] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.3)] backdrop-blur-xl transition-all duration-500 sm:p-6 md:rounded-[32px] md:p-7",
                                            sourceActive && "border-cyan-300/35 shadow-[0_24px_80px_rgba(34,211,238,0.12)]",
                                            isRight ? "order-1 lg:mr-auto lg:max-w-[34rem]" : "order-2 lg:ml-auto lg:max-w-[34rem]"
                                        )}
                                    >
                                        <div
                                            className={cn(
                                                "absolute -left-11 top-7 flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-semibold uppercase tracking-[0.14em] lg:hidden",
                                                sourceActive
                                                    ? "border-cyan-300/35 bg-cyan-300/15 text-white shadow-[0_0_30px_rgba(34,211,238,0.18)]"
                                                    : "border-white/10 bg-white/[0.05] text-zinc-400"
                                            )}
                                        >
                                            {item.step}
                                        </div>
                                        <div className={`absolute inset-0 bg-gradient-to-br ${item.accent}`} />
                                        <div
                                            className={cn(
                                                "absolute top-1/2 hidden h-4 w-4 -translate-y-1/2 rounded-full border border-white/10 bg-white/[0.12] shadow-[0_0_30px_rgba(255,255,255,0.18)] lg:block",
                                                isRight ? "-left-[2.7rem]" : "-right-[2.7rem]"
                                            )}
                                        />

                                        <div className="relative">
                                            <div className="flex items-center justify-between">
                                                <span className="rounded-full border border-white/10 bg-white/[0.08] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-200">
                                                    {item.step}
                                                </span>
                                                <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                                    {item.metric}
                                                </span>
                                            </div>

                                            <div className="mt-6 inline-flex h-12 w-12 items-center justify-center rounded-[18px] border border-white/12 bg-white/[0.08] text-white shadow-[0_12px_30px_rgba(255,255,255,0.08)] sm:mt-8 sm:h-14 sm:w-14 sm:rounded-[22px]">
                                                <Icon className="h-6 w-6" />
                                            </div>

                                            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
                                                {item.eyebrow}
                                            </p>
                                            <h3 className="mt-2 text-[1.65rem] font-semibold tracking-[-0.04em] text-white sm:text-[2rem]">
                                                {item.title}
                                            </h3>
                                            <p className="mt-3 max-w-sm text-sm leading-6 text-zinc-300/90 sm:leading-7">
                                                {item.description}
                                            </p>

                                            <div className="mt-6 rounded-[22px] border border-white/10 bg-black/35 p-3 backdrop-blur-md sm:mt-8 sm:rounded-[26px] sm:p-4">
                                                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                                                    <span>On izleme</span>
                                                    <span>{item.eyebrow}</span>
                                                </div>

                                                <div className="mt-4 space-y-3">
                                                    {item.preview.map(([label, value]) => (
                                                        <div key={label} className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-white/[0.04] px-3 py-2.5 text-[13px] sm:text-sm">
                                                            <span className="text-zinc-400">{label}</span>
                                                            <span className="font-medium text-white">{value}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>

                                            <div className="mt-4 rounded-2xl border border-white/8 bg-white/[0.03] px-3 py-3 text-xs leading-6 text-zinc-400 sm:px-4 sm:py-4 sm:text-sm sm:leading-7 lg:hidden">
                                                <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                                                    Kucuk not
                                                </span>
                                                <span className="mt-2 block text-white">{item.sideTitle}</span>
                                                <span className="mt-2 block">{item.sideText}</span>
                                            </div>
                                        </div>
                                    </motion.article>
                                </motion.div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}

const SLIDER_SLIDES = [
    {
        id: "live-data",
        bg: "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=2560&q=90&auto=format&fit=crop",
        eyebrow: "01 — Gerçek Zamanlı Canlı Veri",
        title: "Gerçek Zamanlı\nCanlı Veri.",
        description: "Şehir ve sektör kırılımlarında, statik veritabanlarından değil doğrudan kaynağında arama yapın. Asla eski veri çekmeyin.",
        terminal: {
            query: 'SELECT * FROM maps WHERE query="Restoran İstanbul"',
            stat: "240 rows/sec"
        },
        cta: { label: "Keşfet", href: landingSignupHref },
        accentColor: "indigo",
    },
    {
        id: "enrichment",
        bg: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=2560&q=90&auto=format&fit=crop",
        eyebrow: "02 — Derin Zenginleştirme",
        title: "Derin\nZenginleştirme.",
        description: "Web sitelerini otomatik tarayarak e-posta ve telefon numaralarını doğrulayın. Her kayıt, satışa hazır hale gelsin.",
        terminal: null,
        cta: { label: "Keşfet", href: landingSignupHref },
        accentColor: "emerald",
    },
    {
        id: "heatmap",
        bg: "https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?w=2560&q=90&auto=format&fit=crop",
        eyebrow: "03 — Coğrafi Analitik",
        title: "Coğrafi\nAnalitik.",
        description: "Rakiplerin ve fırsatların nerede kümelendiğini görsel heat-map üzerinden inceleyin. Pazar boşluklarını anında tespit edin.",
        terminal: null,
        cta: { label: "Keşfet", href: landingSignupHref },
        accentColor: "amber",
    },
];

function TeslaFeatureSlider() {
    const [current, setCurrent] = useState(0);
    const [paused, setPaused] = useState(false);
    const total = SLIDER_SLIDES.length;

    // Auto-advance
    useEffect(() => {
        if (paused) return;
        const interval = setInterval(() => {
            setCurrent((prev) => (prev + 1) % total);
        }, 6000);
        return () => clearInterval(interval);
    }, [paused, total]);

    const prev = () => setCurrent((c) => (c - 1 + total) % total);
    const next = () => setCurrent((c) => (c + 1) % total);

    const slide = SLIDER_SLIDES[current];

    const accentMap: Record<string, string> = {
        indigo: "text-indigo-300",
        emerald: "text-emerald-300",
        amber: "text-amber-300",
    };

    return (
        <section
            id="features"
            className="relative h-[82svh] min-h-[620px] max-h-[780px] w-full overflow-hidden bg-black sm:h-[80svh] sm:min-h-[620px] md:h-[75vh] md:min-h-[520px] md:max-h-[760px]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
        >
            {/* Slides */}
            <AnimatePresence mode="sync">
                <motion.div
                    key={slide.id}
                    initial={{ opacity: 0, scale: 1.04 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0"
                >
                    {/* 4K Background image */}
                    <img
                        src={slide.bg}
                        alt={slide.title}
                        className="absolute inset-0 w-full h-full object-cover"
                        draggable={false}
                    />
                    {/* Heavy gradient overlay to make text readable — Tesla style: dark bottom, fades out midway */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/75 to-black/12" />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/20 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-transparent to-transparent" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_72%,rgba(79,70,229,0.22),transparent_28%),radial-gradient(circle_at_52%_20%,rgba(255,255,255,0.08),transparent_22%)]" />
                </motion.div>
            </AnimatePresence>

            {/* Text Content — pinned to left bottom, like Tesla */}
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-end px-4 pb-16 pt-24 sm:px-8 sm:pb-20 sm:pt-24 md:px-20 md:pb-[4.5rem] md:pt-28 xl:pb-16">
                <AnimatePresence mode="wait">
                    <motion.div
                        key={slide.id + "-text"}
                        initial={{ opacity: 0, y: 40 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -20 }}
                        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                        className="mx-auto w-full max-w-[min(92vw,36rem)] sm:mx-0 sm:max-w-2xl"
                    >
                        {/* Eyebrow */}
                        <p className={cn("mb-3 text-[10px] font-bold uppercase tracking-[0.2em] sm:mb-4 sm:text-xs", accentMap[slide.accentColor])}>
                            {slide.eyebrow}
                        </p>

                        {/* Headline */}
                        <h2 className="mb-4 max-w-[8.4ch] whitespace-pre-line text-[1.92rem] font-bold leading-[1.02] tracking-[-0.05em] text-white drop-shadow-[0_4px_32px_rgba(0,0,0,0.9)] sm:mb-6 sm:max-w-none sm:text-5xl sm:leading-[0.98] md:text-7xl md:leading-[0.94]">
                            {slide.title}
                        </h2>

                        {/* Body */}
                        <p className="mb-5 max-w-[30rem] text-sm font-medium leading-6 text-zinc-200 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] sm:mb-8 sm:text-base sm:leading-relaxed md:text-xl">
                            {slide.description}
                        </p>

                        {/* Terminal for slide 1 */}
                        {slide.terminal && (
                            <div className="mb-6 hidden w-full max-w-md rounded-2xl border border-white/20 bg-black/70 p-4 backdrop-blur-md sm:block sm:mb-8">
                                <div className="flex items-center gap-2 mb-3">
                                    <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">Live Query</span>
                                </div>
                                <code className="mb-3 block break-words font-mono text-xs text-emerald-300 sm:text-sm">{slide.terminal.query}</code>
                                <div className="flex flex-col items-start gap-3 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex gap-1">
                                        {[...Array(5)].map((_, i) => (
                                            <div
                                                key={i}
                                                className="h-1.5 rounded-full bg-emerald-500/60"
                                                style={{ width: `${12 + i * 8}px`, animationDelay: `${i * 0.15}s` }}
                                            />
                                        ))}
                                    </div>
                                    <span className="text-xs font-mono text-zinc-400">{slide.terminal.stat}</span>
                                </div>
                            </div>
                        )}

                        {/* CTA */}
                        <div className="pointer-events-auto flex justify-start">
                            <Link
                                href={slide.cta.href}
                                className="inline-flex w-full items-center justify-center gap-2 rounded-btn bg-primary px-8 py-4 text-sm font-bold text-white shadow-[0_8px_32px_rgba(79,70,229,0.45)] transition-all hover:-translate-y-0.5 hover:bg-primary-hover hover:shadow-[0_12px_40px_rgba(79,70,229,0.55)] active:scale-[0.98] sm:w-auto"
                            >
                                {slide.cta.label}
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                        </div>
                    </motion.div>
                </AnimatePresence>
            </div>

            {/* Nav — dots + arrows, Tesla style: bottom right */}
            <div className="absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-black/45 px-3 py-2 backdrop-blur-md sm:bottom-8 sm:gap-4 sm:border-transparent sm:bg-transparent sm:px-0 sm:py-0 md:bottom-10 md:left-auto md:right-10 md:translate-x-0">
                {/* Prev */}
                <button
                    onClick={prev}
                    aria-label="Önceki"
                    className="h-10 w-10 rounded-full border border-white/30 bg-black/30 backdrop-blur-md flex items-center justify-center text-white hover:bg-white/20 transition-all"
                >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path d="M10 3L5 8L10 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                </button>

                {/* Dots */}
                <div className="flex items-center gap-2">
                    {SLIDER_SLIDES.map((s, i) => (
                        <button
                            key={s.id}
                            onClick={() => setCurrent(i)}
                            aria-label={`Slayt ${i + 1}`}
                            className={cn(
                                "rounded-full transition-all duration-500",
                                i === current
                                    ? "w-8 h-2 bg-white"
                                    : "w-2 h-2 bg-white/40 hover:bg-white/70"
                            )}
                        />
                    ))}
                </div>

                {/* Next */}
                <button
                    onClick={next}
                    aria-label="Sonraki"
                    className="h-10 w-10 rounded-full border border-white/30 bg-black/30 backdrop-blur-md flex items-center justify-center text-white hover:bg-white/20 transition-all"
                >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path d="M6 3L11 8L6 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                </button>
            </div>

            {/* Progress bar — thin line at very bottom */}
            {!paused && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-white/10 z-30">
                    <motion.div
                        key={slide.id + "-bar"}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 6, ease: "linear" }}
                        className="h-full bg-white origin-left"
                    />
                </div>
            )}
        </section>
    );
}
