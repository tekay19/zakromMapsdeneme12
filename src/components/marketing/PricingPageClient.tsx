"use client";

import { SUBSCRIPTION_PLANS, CREDIT_COSTS, CREDIT_COSTS_BY_TIER } from "@/lib/constants/pricing";
import { CheckCircle2, ShieldCheck, Zap } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Tilt3D } from "@/components/marketing/Tilt3D";
import SiteHeader from "@/components/marketing/SiteHeader";
import { FOOTER_LEGAL_BADGES, FOOTER_LEGAL_LINKS } from "@/lib/marketing/landing-content";
import { useMotionBudget } from "@/hooks/useMotionBudget";
import { motion } from "framer-motion";

export default function PricingPageClient() {
    const { budget, isLite } = useMotionBudget();
    const pageLoadCosts = CREDIT_COSTS_BY_TIER.PAGE_LOAD;
    return (
        <div data-motion={budget} className="min-h-screen bg-background text-foreground relative overflow-hidden">
            <SiteHeader />

            {/* Background Glow */}
            <div className={cn(
                "fixed -top-40 left-[-150px] w-[500px] h-[500px] rounded-full bg-primary/30 blur-[130px] pointer-events-none -z-10",
                !isLite && "public-orb-float"
            )} />
            <div className={cn(
                "fixed -top-10 right-[-100px] w-[400px] h-[400px] rounded-full bg-indigo-500/20 blur-[120px] pointer-events-none -z-10",
                !isLite && "public-orb-float [animation-delay:-1.5s]"
            )} />
            <div className={cn(
                "fixed -bottom-32 left-1/3 w-[600px] h-[600px] rounded-full bg-accent/25 blur-[140px] pointer-events-none -z-10",
                !isLite && "public-orb-float [animation-delay:-3s]"
            )} />

            <main className="max-w-6xl mx-auto public-reveal px-6 pt-32 pb-24">
                {/* Header */}
                <motion.div
                    initial={isLite ? false : { opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6 }}
                    className="text-center space-y-4 mb-16"
                >
                    <h1 className="text-4xl md:text-6xl font-black tracking-tighter text-glow">
                        Basit, Şeffaf <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-cyan-400 to-accent">Fiyatlandırma</span>
                    </h1>
                    <p className="type-subtitle text-foreground/70 max-w-xl mx-auto">
                        Google Maps odaklı lead toplama ve export ihtiyaçlarınıza uygun planı seçin.
                        Tüm planlar aylık faturalandırılır ve istediğiniz zaman iptal edilebilir.
                    </p>
                </motion.div>

                {/* Credit Cost Info */}
                <motion.div
                    initial={isLite ? false : { opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.1 }}
                >
                    <Tilt3D disabled={isLite} className="mb-12 p-6 rounded-2xl bg-white/5 border border-border/10 max-w-3xl mx-auto">
                        <h3 className="text-sm font-bold text-foreground/80 mb-4 flex items-center gap-2 public-depth-1">
                            <Zap className="w-4 h-4 text-primary" /> Kredi Kullanımı
                        </h3>

                        {/* Arama Maliyetleri */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-foreground/60 mb-4">
                            <div className="flex justify-between p-2 rounded-lg bg-white/5">
                                <span>Arama (Grid Tarama)</span>
                                <span className="font-mono text-primary">{CREDIT_COSTS.SEARCH} Kredi</span>
                            </div>
                            <div className="flex justify-between p-2 rounded-lg bg-white/5">
                                <span>Sayfa Yükleme (Plana Göre)</span>
                                <span className="font-mono text-primary">
                                    FREE {pageLoadCosts.FREE} • Starter {pageLoadCosts.STARTER} • Growth {pageLoadCosts.PRO} • Business {pageLoadCosts.BUSINESS}
                                </span>
                            </div>
                        </div>

                        {/* İletişim ve Export */}
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs text-foreground/60">
                            <div className="flex justify-between p-2 rounded-lg bg-white/5">
                                <span>Email Açma</span>
                                <span className="font-mono text-primary">{CREDIT_COSTS.UNLOCK_CONTACT} Kredi</span>
                            </div>
                            <div className="flex justify-between p-2 rounded-lg bg-white/5">
                                <span>CSV/Excel/JSON Export</span>
                                <span className="font-mono text-emerald-400">Ücretsiz ✓</span>
                            </div>
                            <div className="flex justify-between p-2 rounded-lg bg-white/5">
                                <span>PNG Export</span>
                                <span className="font-mono text-primary">{CREDIT_COSTS.EXPORT_PNG} Kredi</span>
                            </div>
                            <div className="flex justify-between p-2 rounded-lg bg-white/5">
                                <span>PDF Export</span>
                                <span className="font-mono text-primary">{CREDIT_COSTS.EXPORT_PDF} Kredi</span>
                            </div>
                        </div>
                    </Tilt3D>
                </motion.div>

                {/* Pricing Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {SUBSCRIPTION_PLANS.map((plan, index) => (
                        <motion.div
                            key={plan.id}
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: isLite ? 0 : 0.2 + (index * 0.1) }}
                        >
                            <Tilt3D
                                disabled={isLite}
                                className={cn(
                                    "relative p-8 rounded-3xl border space-y-6",
                                    plan.highlight
                                        ? "bg-primary/10 border-primary/30 shadow-2xl shadow-primary/10"
                                        : "bg-white/5 border-border/10"
                                )}
                                maxTilt={6}
                            >
                                {plan.highlight && (
                                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 bg-primary rounded-full text-[10px] font-black uppercase tracking-widest">
                                        En Popüler
                                    </div>
                                )}

                                <div>
                                    <h3 className="text-xl font-bold public-depth-1">{plan.name}</h3>
                                    <p className="text-sm text-foreground/40 mt-1">{plan.description}</p>
                                </div>

                                <div>
                                    <span className="text-4xl font-black">
                                        {plan.price === 0 ? "Ücretsiz" : `$${plan.price}`}
                                    </span>
                                    {plan.price > 0 && (
                                        <span className="text-sm text-foreground/40">/ay</span>
                                    )}
                                </div>

                                <div className="text-xs text-foreground/50">
                                    <span className="font-mono text-lg text-foreground">{plan.credits.toLocaleString()}</span> Kredi / Ay
                                </div>

                                <ul className="space-y-3">
                                    {plan.features.map((feature, i) => (
                                        <li key={i} className="flex items-start gap-2 text-sm text-foreground/70">
                                            <CheckCircle2 className={cn(
                                                "w-4 h-4 mt-0.5 shrink-0",
                                                plan.highlight ? "text-primary" : "text-foreground/30"
                                            )} />
                                            {feature}
                                        </li>
                                    ))}
                                </ul>

                                <Link
                                    href={plan.price === 0 ? "/auth/signup" : `/dashboard/settings?upgrade=${plan.id}`}
                                    className={cn(
                                        "block w-full text-center py-4 rounded-xl font-bold transition-all",
                                        plan.highlight
                                            ? "bg-gradient-to-r from-primary to-accent text-white hover:scale-[1.02] hover:shadow-[0_0_30px_-5px_var(--color-primary)] shadow-lg"
                                            : "bg-white/10 text-foreground hover:bg-foreground/5 hover:-translate-y-0.5"
                                    )}
                                >
                                    {plan.price === 0 ? "Ücretsiz Başla" : "Planı Seç"}
                                </Link>
                            </Tilt3D>
                        </motion.div>
                    ))}
                </div>

                {/* FAQ / Notes */}
                <div className="mt-20 text-center text-sm text-foreground/40 max-w-2xl mx-auto space-y-4">
                    <p>
                        Tüm fiyatlar USD cinsindendir. Kurumsal faturalama için <a href="mailto:sales@zakrom.io" className="text-primary hover:underline">sales@zakrom.io</a> adresine ulaşın.
                    </p>
                    <p>
                        Krediler aylık yenilenir. Kullanılmayan krediler bir sonraki fatura dönemine aktarılmaz.
                    </p>
                </div>
            </main>
            <footer className="border-t border-border/10 bg-background relative z-10 mt-auto">
                <div className="container-fluid py-12 space-y-10">
                    <div className="grid lg:grid-cols-3 gap-6">
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-black text-xs">Z</div>
                                <span className="text-lg font-bold tracking-tight">Zakrom</span>
                            </div>
                            <p className="text-foreground/65 max-w-sm">
                                Zakrom, Google Maps tabanlı lead intelligence altyapısı ile satış ekiplerine hedeflenmiş pazar verisi sağlar.
                            </p>
                        </div>

                        <div>
                            <p className="text-xs tracking-[0.2em] text-foreground/70 mb-3">GÜVEN MERKEZİ</p>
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
                            <p className="text-xs tracking-[0.2em] text-foreground/70 mb-3">HUKUKİ</p>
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
