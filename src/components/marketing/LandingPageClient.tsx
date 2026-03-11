"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import {
    ArrowRight,
    Building2,
    ChevronDown,
    ChevronUp,
    CircleCheck,
    Download,
    MailSearch,
    Map,
    Menu,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Target,
    Users,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tilt3D } from "@/components/marketing/Tilt3D";
import { useMotionBudget } from "@/hooks/useMotionBudget";
import SiteHeader from "@/components/marketing/SiteHeader";
import {
    FEATURE_MENU_ITEMS,
    FOOTER_LEGAL_BADGES,
    FOOTER_LEGAL_LINKS,
    INTEGRATION_ITEMS,
    SOLUTION_MENU_ITEMS,
    type FeatureIconKey,
    type SolutionIconKey,
} from "@/lib/marketing/landing-content";

type PreviewTab = "heatmap" | "liste";

const HERO_JOURNEY_STEPS = [
    {
        id: "step-source",
        title: "Pazar Taraması",
        subtitle: "Şehir + kategori kombinasyonu eşleşir.",
        eta: "00:40",
    },
    {
        id: "step-enrich",
        title: "Lead Zenginleştirme",
        subtitle: "İletişim sinyalleri ve filtreler uygulanır.",
        eta: "02:20",
    },
    {
        id: "step-list",
        title: "Hedef Liste",
        subtitle: "CRM'e hazır çıktı tek panelde üretilir.",
        eta: "05:00",
    },
];

const HEATMAP_ORBS = [
    { id: "orb-1", left: "18%", top: "62%" },
    { id: "orb-2", left: "36%", top: "48%" },
    { id: "orb-3", left: "62%", top: "56%" },
    { id: "orb-4", left: "72%", top: "36%" },
];

// Header components moved to SiteHeader.tsx

function FeatureIcon({ icon }: { icon: FeatureIconKey }) {
    if (icon === "scraper") return <Map className="w-4 h-4 text-blue-300" />;
    if (icon === "email") return <MailSearch className="w-4 h-4 text-cyan-300" />;
    if (icon === "heatmap") return <Sparkles className="w-4 h-4 text-indigo-300" />;
    if (icon === "export") return <Download className="w-4 h-4 text-sky-300" />;
    return <SlidersHorizontal className="w-4 h-4 text-blue-200" />;
}

function SolutionIcon({ icon }: { icon: SolutionIconKey }) {
    if (icon === "realtor") return <Building2 className="w-4 h-4 text-blue-300" />;
    if (icon === "sales") return <Target className="w-4 h-4 text-cyan-300" />;
    if (icon === "agency") return <Users className="w-4 h-4 text-sky-300" />;
    return <Map className="w-4 h-4 text-indigo-300" />;
}

export default function LandingPageClient() {
    const heroVisualRef = useRef<HTMLDivElement | null>(null);
    const prefersReducedMotion = useReducedMotion();
    const { budget, isLite } = useMotionBudget();
    const [activePreview, setActivePreview] = useState<PreviewTab>("heatmap");
    const [heroJourneyIndex, setHeroJourneyIndex] = useState(0);

    const { scrollYProgress: heroScrollProgress } = useScroll({
        target: heroVisualRef,
        offset: ["start end", "end start"],
    });
    const heroCardY = useTransform(heroScrollProgress, [0, 1], [36, -26]);
    const heroCardScale = useTransform(heroScrollProgress, [0, 1], [0.96, 1.02]);
    const heroJourneyProgress = ((heroJourneyIndex + 1) / HERO_JOURNEY_STEPS.length) * 100;



    useEffect(() => {
        if (prefersReducedMotion || isLite) return;
        const interval = setInterval(() => {
            setHeroJourneyIndex((current) => (current + 1) % HERO_JOURNEY_STEPS.length);
        }, 2200);
        return () => clearInterval(interval);
    }, [isLite, prefersReducedMotion]);

    const integrationLoop = useMemo(
        () => [...INTEGRATION_ITEMS, ...INTEGRATION_ITEMS],
        []
    );



    return (
        <div
            data-motion={budget}
            className="min-h-screen bg-background text-foreground selection:bg-primary/20 relative overflow-x-hidden scroll-smooth"
        >
            <div className="fixed inset-0 bg-mesh opacity-45 pointer-events-none z-0" />
            <div className={cn(
                "fixed -top-40 left-[-150px] w-[500px] h-[500px] rounded-full bg-primary/30 blur-[130px] pointer-events-none z-0",
                !isLite && "public-orb-float"
            )} />
            <div className={cn(
                "fixed -top-10 right-[-100px] w-[400px] h-[400px] rounded-full bg-indigo-500/20 blur-[120px] pointer-events-none z-0",
                !isLite && "public-orb-float [animation-delay:-1.5s]"
            )} />
            <div className={cn(
                "fixed -bottom-32 left-1/3 w-[600px] h-[600px] rounded-full bg-accent/25 blur-[140px] pointer-events-none z-0",
                !isLite && "public-orb-float [animation-delay:-3s]"
            )} />

            <SiteHeader />

            <main className="relative z-10 pt-28">
                <section className="section-gap">
                    <div className="container-fluid grid lg:grid-cols-2 gap-10 items-center">
                        <div className="space-y-6 public-reveal">
                            <motion.div
                                initial={isLite ? false : { opacity: 0, y: 15 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5 }}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-border/10 shadow-sm"
                            >
                                <CircleCheck className="w-4 h-4 text-emerald-400" />
                                <span className="type-caption text-foreground/80 font-semibold tracking-wide">CANLI VERİ ODAKLI SATIŞ ALTYAPISI</span>
                            </motion.div>
                            <motion.h1
                                initial={isLite ? false : { opacity: 0, scale: 0.95, filter: "blur(10px)" }}
                                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                                transition={{ duration: 0.7, ease: "easeOut", delay: 0.1 }}
                                className="type-display text-glow leading-tight"
                            >
                                Google Maps verisini
                                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-primary via-cyan-400 to-accent mt-1 pb-2">
                                    satış fırsatına dönüştür.
                                </span>
                            </motion.h1>
                            <motion.p
                                initial={isLite ? false : { opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5, delay: 0.2 }}
                                className="type-subtitle text-foreground/75 max-w-xl text-balance"
                            >
                                Zakrom ile Google Maps lead bulma, email zenginleştirme ve heatmap tabanlı pazar analizi
                                tek akışta birleşir. Ekibin ilk 5 dakikada hedef listeye ulaşır.
                            </motion.p>
                            <motion.div
                                initial={isLite ? false : { opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.5, delay: 0.3 }}
                                className="flex flex-wrap items-center gap-4 pt-2"
                            >
                                <Link href="/pricing" className="h-14 px-8 rounded-2xl bg-gradient-to-r from-primary to-accent text-white font-bold inline-flex items-center gap-2 hover:scale-[1.02] hover:shadow-[0_0_30px_-5px_var(--color-primary)] transition-all">
                                    Planları İncele <ArrowRight className="w-5 h-5" />
                                </Link>
                                <Link href="#product-preview" className="h-14 px-8 rounded-2xl border border-border/15 bg-white/5 text-foreground/90 font-semibold inline-flex items-center hover:bg-white/10 transition-colors backdrop-blur-sm">
                                    Ürün Turu
                                </Link>
                            </motion.div>
                            <motion.div
                                initial={isLite ? false : { opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.5, delay: 0.4 }}
                                className="flex flex-wrap gap-2 pt-2"
                            >
                                {["Canlı kaynak tarama", "Stripe ile güvenli ödeme", "CRM dostu export"].map((item) => (
                                    <span key={item} className="px-3 py-1.5 rounded-lg bg-white/5 border border-border/10 text-xs text-foreground/70">
                                        {item}
                                    </span>
                                ))}
                            </motion.div>

                            <section className="rounded-2xl border border-border/10 bg-white/[0.04] p-4">
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm font-semibold text-foreground/95">5 dakika içinde hedef liste akışı</p>
                                    <span className="text-xs font-mono text-cyan-200">{HERO_JOURNEY_STEPS[heroJourneyIndex]?.eta}</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-white/10 mt-3 overflow-hidden">
                                    <motion.div
                                        className="h-full rounded-full bg-gradient-to-r from-primary to-accent"
                                        animate={{ width: `${heroJourneyProgress}%` }}
                                        transition={{ duration: prefersReducedMotion ? 0 : 0.6, ease: "easeOut" }}
                                    />
                                </div>
                                <div className="grid sm:grid-cols-3 gap-2 mt-3">
                                    {HERO_JOURNEY_STEPS.map((step, index) => {
                                        const active = index === heroJourneyIndex;
                                        const completed = index < heroJourneyIndex;
                                        return (
                                            <div
                                                key={step.id}
                                                className={cn(
                                                    "rounded-xl border p-3 transition-all",
                                                    active
                                                        ? "border-cyan-300/40 bg-cyan-400/10"
                                                        : completed
                                                            ? "border-emerald-300/30 bg-emerald-400/10"
                                                            : "border-border/10 bg-white/[0.03]"
                                                )}
                                            >
                                                <p className="text-xs font-bold text-foreground">{step.title}</p>
                                                <p className="text-[11px] text-foreground/60 mt-1 leading-relaxed">{step.subtitle}</p>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        </div>

                        <Tilt3D className="rounded-2xl border border-border/10 bg-card p-4 shadow-2xl public-reveal" disabled={isLite}>
                            <motion.div
                                ref={heroVisualRef}
                                style={{
                                    y: prefersReducedMotion ? 0 : heroCardY,
                                    scale: prefersReducedMotion ? 1 : heroCardScale,
                                }}
                            >
                                <div className="h-10 rounded-lg bg-white/5 border border-border/10 flex items-center px-3 gap-2 mb-4 public-depth-1">
                                    <span className="w-2.5 h-2.5 rounded-full bg-red-400/40" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-yellow-400/40" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/40" />
                                </div>
                                <div className="relative aspect-[16/10] rounded-xl overflow-hidden border border-border/10">
                                    <Image
                                        src="/dashboard-preview.png"
                                        alt="Zakrom Google Maps lead analizi dashboard ekranı"
                                        fill
                                        className="object-cover"
                                        priority
                                    />
                                    <div className="absolute inset-0 pointer-events-none">
                                        <div className="absolute inset-0 bg-gradient-to-tr from-primary/20 via-transparent to-accent/20" />
                                        {!prefersReducedMotion && !isLite ? (
                                            <motion.div
                                                className="absolute left-4 right-4 h-[2px] bg-cyan-300/65 blur-[1px]"
                                                animate={{ top: ["18%", "78%", "18%"] }}
                                                transition={{ duration: 6.8, repeat: Infinity, ease: "easeInOut" }}
                                            />
                                        ) : null}
                                        {(isLite ? HEATMAP_ORBS.slice(0, 2) : HEATMAP_ORBS).map((orb, index) => (
                                            <motion.div
                                                key={orb.id}
                                                className="absolute w-20 h-20 rounded-full border border-cyan-300/30 bg-cyan-400/15 will-change-transform"
                                                style={{ left: orb.left, top: orb.top }}
                                                animate={
                                                    prefersReducedMotion || isLite
                                                        ? { opacity: 0.25, scale: 1 }
                                                        : { opacity: [0.12, 0.55, 0.18], scale: [0.72, 1.18, 0.9] }
                                                }
                                                transition={{
                                                    duration: 5.5,
                                                    repeat: Infinity,
                                                    delay: index * 0.45,
                                                    ease: "easeInOut",
                                                }}
                                            />
                                        ))}
                                    </div>
                                </div>
                            </motion.div>
                        </Tilt3D>
                    </div>
                </section>

                <section className="pb-10">
                    <div className="container-fluid overflow-hidden rounded-xl border border-border/10 bg-white/[0.02]">
                        <div className={cn("marquee-track py-3", isLite && "marquee-lite")}>
                            {integrationLoop.map((integration, index) => (
                                <div
                                    key={`${integration.id}-${index}`}
                                    className="mx-2 shrink-0 px-4 py-2 rounded-lg bg-white/5 border border-border/10 text-foreground/70 text-sm font-medium"
                                >
                                    {integration.label}
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <section id="features" className="section-gap">
                    <div className="container-fluid">
                        <div className="max-w-2xl mb-8">
                            <h2 className="type-h1">Teknik Özellikler</h2>
                            <p className="type-body text-foreground/70 mt-3">
                                Veri çekme, iletişim zenginleştirme ve pazar görselleştirme akışlarını tek panelde yönetin.
                            </p>
                        </div>
                        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                            {FEATURE_MENU_ITEMS.map((feature) => (
                                <article
                                    id={`feature-${feature.id}`}
                                    key={feature.id}
                                    className="glass-card rounded-2xl p-5 public-3d-card gpu-layer"
                                >
                                    <div className="w-10 h-10 rounded-lg bg-white/5 border border-border/10 flex items-center justify-center mb-4 public-depth-1">
                                        <FeatureIcon icon={feature.icon} />
                                    </div>
                                    <h3 className="type-h2 public-depth-1">{feature.title}</h3>
                                    <p className="type-body text-foreground/65 mt-2">{feature.description}</p>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>

                <section id="solutions" className="section-gap">
                    <div className="container-fluid">
                        <div className="max-w-2xl mb-8">
                            <h2 className="type-h1">Sektörel Çözümler</h2>
                            <p className="type-body text-foreground/70 mt-3">
                                Ürünü kendi iş modeline uyarlamak için hazır kullanım senaryoları.
                            </p>
                        </div>
                        <div className="grid lg:grid-cols-2 gap-4">
                            {SOLUTION_MENU_ITEMS.map((solution) => (
                                <article key={solution.id} className="glass-card rounded-2xl p-5 flex items-start gap-4 public-3d-card gpu-layer">
                                    <div className="w-11 h-11 rounded-lg bg-white/5 border border-border/10 flex items-center justify-center shrink-0 public-depth-1">
                                        <SolutionIcon icon={solution.icon} />
                                    </div>
                                    <div>
                                        <h3 className="type-h2 public-depth-1">{solution.title}</h3>
                                        <p className="type-body text-foreground/65 mt-2">{solution.description}</p>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>

                <section id="product-preview" className="section-gap">
                    <div className="container-fluid">
                        <div className="max-w-2xl mb-8">
                            <h2 className="type-h1">Dashboard Deneyimi</h2>
                            <p className="type-body text-foreground/70 mt-3">
                                İçeri girdiğinizde sizi neyin beklediğini önceden görün: heatmap ve liste ekranı tek akışta.
                            </p>
                        </div>

                        <div className="grid xl:grid-cols-[280px,1fr] gap-4">
                            <div className="space-y-3" role="tablist" aria-label="Dashboard önizleme sekmeleri">
                                <button
                                    id="tab-heatmap"
                                    role="tab"
                                    className={cn(
                                        "w-full text-left rounded-xl border p-4 transition-colors",
                                        activePreview === "heatmap"
                                            ? "bg-primary/10 border-primary/30"
                                            : "bg-white/5 border-border/10 hover:bg-white/10"
                                    )}
                                    onClick={() => setActivePreview("heatmap")}
                                    aria-selected={activePreview === "heatmap"}
                                    aria-controls="preview-heatmap"
                                >
                                    <p className="text-sm font-bold">Heatmap Görünümü</p>
                                    <p className="text-xs text-foreground/60 mt-1">Yoğun bölge ve fırsat kümelerini haritada görüntüleyin.</p>
                                </button>
                                <button
                                    id="tab-liste"
                                    role="tab"
                                    className={cn(
                                        "w-full text-left rounded-xl border p-4 transition-colors",
                                        activePreview === "liste"
                                            ? "bg-primary/10 border-primary/30"
                                            : "bg-white/5 border-border/10 hover:bg-white/10"
                                    )}
                                    onClick={() => setActivePreview("liste")}
                                    aria-selected={activePreview === "liste"}
                                    aria-controls="preview-liste"
                                >
                                    <p className="text-sm font-bold">Lead Liste Görünümü</p>
                                    <p className="text-xs text-foreground/60 mt-1">Filtrelenmiş işletme listesinden doğrudan export akışına geçin.</p>
                                </button>
                            </div>

                            <div className="grid md:grid-cols-2 gap-4">
                                <div className="rounded-2xl overflow-hidden border border-border/10 bg-card public-3d-card gpu-layer">
                                    <div className="relative aspect-[16/11]">
                                        <div
                                            id="preview-heatmap"
                                            role="tabpanel"
                                            aria-labelledby="tab-heatmap"
                                            hidden={activePreview !== "heatmap"}
                                            className="absolute inset-0"
                                        >
                                            <Image
                                                src="/nano-hero-2.png"
                                                alt="Zakrom heatmap analizi ekranı"
                                                fill
                                                className="object-cover"
                                            />
                                        </div>
                                        <div
                                            id="preview-liste"
                                            role="tabpanel"
                                            aria-labelledby="tab-liste"
                                            hidden={activePreview !== "liste"}
                                            className="absolute inset-0"
                                        >
                                            <Image
                                                src="/nano-hero-1.png"
                                                alt="Zakrom hedef lead listeleme ekranı"
                                                fill
                                                className="object-cover"
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div className="rounded-2xl overflow-hidden border border-border/10 bg-card public-3d-card gpu-layer">
                                    <div className="relative aspect-[16/11]">
                                        <Image
                                            src="/dashboard-preview.png"
                                            alt="Zakrom pazar analizi dashboard birleşik görünümü"
                                            fill
                                            className="object-cover"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>



                <section className="pb-24">
                    <div className="container-fluid">
                        <div className="rounded-2xl border border-border/10 bg-gradient-to-r from-primary/15 to-accent/15 p-8 md:p-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 public-3d-card gpu-layer">
                            <div>
                                <h3 className="type-h2 public-depth-1">Hazırsan fiyatlandırma planını seç ve başla.</h3>
                                <p className="type-body text-foreground/75 mt-2">Ücretsiz planla dene, ihtiyaç arttıkça Starter, Growth veya Business&apos;a geç.</p>
                            </div>
                            <Link
                                href="/pricing"
                                className="h-12 px-6 rounded-xl bg-gradient-to-r from-primary to-accent text-white font-bold inline-flex items-center justify-center gap-2 hover:scale-[1.02] hover:shadow-[0_0_30px_-5px_var(--color-primary)] transition-all"
                            >
                                Pricing&apos;e Git <ArrowRight className="w-4 h-4" />
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="border-t border-border/10 bg-background relative z-10">
                <div className="container-fluid py-12 space-y-10">
                    <div className="grid lg:grid-cols-3 gap-6">
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-black text-xs">Z</div>
                                <span className="text-lg font-bold tracking-tight">Zakrom</span>
                            </div>
                            <p className="type-body text-foreground/65 max-w-sm">
                                Zakrom, Google Maps tabanlı lead intelligence altyapısı ile satış ekiplerine hedeflenmiş pazar verisi sağlar.
                            </p>
                        </div>

                        <div>
                            <p className="type-caption text-foreground/70 mb-3">GÜVEN MERKEZİ</p>
                            <div className="space-y-2">
                                {FOOTER_LEGAL_BADGES.map((badge) => (
                                    <div key={badge.label} className="rounded-xl border border-border/10 bg-white/5 p-3">
                                        <div className="flex items-center gap-2">
                                            <ShieldCheck className="w-4 h-4 text-emerald-300" />
                                            <span className="text-sm font-bold">{badge.label}</span>
                                        </div>
                                        <p className="text-xs text-foreground/60 mt-1">{badge.description}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div>
                            <p className="type-caption text-foreground/70 mb-3">HUKUKİ</p>
                            <div className="space-y-2">
                                {FOOTER_LEGAL_LINKS.map((link) => (
                                    <Link
                                        key={link.label}
                                        href={link.href}
                                        className="block rounded-lg border border-border/10 bg-white/5 px-3 py-2 text-sm text-foreground/80 hover:bg-white/10 transition-colors"
                                    >
                                        {link.label}
                                    </Link>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="pt-5 border-t border-border/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-foreground/45">
                        <span>© 2026 Zakrom. Tüm hakları saklıdır.</span>
                        <span>Bu sayfadaki hukuki içerik bilgilendirme amaçlıdır.</span>
                    </div>
                </div>
            </footer>
        </div >
    );
}
