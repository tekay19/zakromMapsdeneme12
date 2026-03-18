"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useScroll, useTransform } from "framer-motion";
import {
    ArrowRight,
    Bot,
    ChevronDown,
    CreditCard,
    HelpCircle,
    Lock,
    Search,
    ShieldCheck,
    Sparkles,
    Zap,
} from "lucide-react";

import MarketingFooter from "@/components/marketing/MarketingFooter";
import SiteHeader from "@/components/marketing/SiteHeader";
import { useMotionBudget } from "@/hooks/useMotionBudget";
import { FAQ_ITEMS } from "@/lib/marketing/landing-content";
import { cn } from "@/lib/utils";

const CATEGORIES = [
    { id: "all", label: "Tümü", icon: Sparkles },
    { id: "platform", label: "Platform", icon: HelpCircle },
    { id: "credits", label: "Krediler", icon: CreditCard },
    { id: "features", label: "Özellikler", icon: Zap },
    { id: "security", label: "Güvenlik", icon: Lock },
    { id: "ai", label: "AI ve teknoloji", icon: Bot },
];

const CATEGORY_MAP: Record<string, string> = {
    "platform-ne-vaat-ediyor": "platform",
    "sistem-nasil-calisiyor": "platform",
    "kredi-nasil-isler": "credits",
    "kredi-yenilenme": "credits",
    "kredi-devretme": "credits",
    "veri-guncellik": "features",
    "realtime-ne-demek": "features",
    "email-finder-aciklama": "features",
    "heatmap-ne-ise-yarar": "features",
    "ucretsizden-ucretliye": "credits",
    "api-ve-export": "features",
    "abonelik-iptal": "credits",
    "stripe-sureci": "security",
    "kvkk-gdpr": "security",
    "business-guvenlik": "security",
    "yapay-zeka-entegrasyonu": "ai",
    "manuel-fark": "ai",
    "lead-kalitesi": "ai",
    "location-filter": "features",
};

const LOCATION_FAQ: typeof FAQ_ITEMS[0] = {
    id: "location-filter",
    question: "Arama sonuçlarında hedeflediğim şehir veya semt dışından işletmeler çıkıyor mu?",
    answer:
        "Hayır. Zakrom, strict location filtering mantığıyla hedef dışındaki adresleri temizler. Google Maps yakın çevreyi döndürse bile listeyi şehir ve semt verileriyle filtreleriz.",
};

const ALL_FAQ_ITEMS = [LOCATION_FAQ, ...FAQ_ITEMS];

const VP = { once: true, amount: 0.15 } as const;

export default function FAQPageClient() {
    const [activeFaqId, setActiveFaqId] = useState<string>("");
    const [activeCategory, setActiveCategory] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const { budget, isLite } = useMotionBudget();
    
    const { scrollY } = useScroll();
    const heroOpacity = useTransform(scrollY, [0, 500], [1, 0]);
    const heroY = useTransform(scrollY, [0, 500], [0, 150]);

    useEffect(() => {
        const syncHash = () => {
            const hashId = window.location.hash.replace("#", "");
            if (!hashId) return;
            const matchedItem = ALL_FAQ_ITEMS.find((item) => item.id === hashId);
            if (!matchedItem) return;
            setActiveFaqId(matchedItem.id);
            setActiveCategory(CATEGORY_MAP[matchedItem.id] ?? "all");
            
            // Scroll to the element after a brief delay to ensure rendering
            setTimeout(() => {
                const element = document.getElementById(hashId);
                if (element) {
                    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }, 100);
        };

        syncHash();
        window.addEventListener("hashchange", syncHash);
        return () => window.removeEventListener("hashchange", syncHash);
    }, []);

    const filteredItems = ALL_FAQ_ITEMS.filter((item) => {
        const matchesCategory = activeCategory === "all" || CATEGORY_MAP[item.id] === activeCategory;
        const matchesSearch =
            !searchQuery ||
            item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.answer.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCategory && matchesSearch;
    });

    return (
        <div data-motion={budget} className="bg-black min-h-screen text-white selection:bg-white selection:text-black">
            <SiteHeader />

            <main>
                {/* ════════════ CINEMATIC HERO ════════════ */}
                <section className="relative flex min-h-[46svh] flex-col items-center justify-center overflow-hidden pt-24 pb-10 md:min-h-[50vh] md:pt-32 md:pb-16">
                    {/* Abstract ambient backdrop */}
                    <div className="absolute inset-0 pointer-events-none">
                        <div className="absolute -top-1/4 left-1/2 -translate-x-1/2 w-[700px] h-[500px] bg-white/5 rounded-full blur-[140px] mix-blend-screen" />
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.08),transparent_38%)] opacity-80 mix-blend-overlay pointer-events-none" />
                        {/* Stark horizontal light ray */}
                        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent shadow-[0_0_20px_rgba(255,255,255,0.3)]" />
                    </div>

                    <motion.div 
                        style={isLite ? {} : { opacity: heroOpacity, y: heroY }}
                        className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-5 text-center sm:px-6 md:gap-8"
                    >
                        <motion.div 
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1.5 px-4 text-xs font-semibold uppercase tracking-widest text-zinc-300 backdrop-blur-md"
                        >
                            <HelpCircle className="h-3 w-3 text-white" />
                            Sık Sorulan Sorular
                        </motion.div>

                        <motion.h1 
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                            className="text-4xl font-bold leading-[1.05] tracking-tighter text-white sm:text-5xl md:text-6xl lg:text-7xl"
                        >
                            Tüm Net Cevaplar. <br />
                            Tek Bir Yerde.
                        </motion.h1>

                        <motion.p 
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="max-w-2xl text-base font-medium leading-relaxed text-zinc-400 sm:text-lg md:text-xl"
                        >
                            Ürün, kredi ve veri akışıyla ilgili aradığınız her şeye hızlıca ulaşın.
                        </motion.p>
                    </motion.div>
                </section>

                {/* ════════════ SEARCH & FILTERS ════════════ */}
                <section className="relative z-20 bg-black py-10 md:py-12">
                    <div className="container mx-auto max-w-4xl px-5 sm:px-6">
                        <div className="mb-8 relative group">
                            <div className="absolute inset-0 bg-white/5 rounded-2xl blur-xl transition-opacity opacity-0 group-focus-within:opacity-100" />
                            <div className="relative flex items-center rounded-2xl border border-white/10 bg-zinc-900/60 p-2 backdrop-blur-xl transition-all focus-within:border-white/30 focus-within:bg-zinc-900/80">
                                <Search className="absolute left-5 h-5 w-5 text-zinc-500" />
                                <input
                                    type="text"
                                    placeholder="Soru veya anahtar kelime ara..."
                                    value={searchQuery}
                                    onChange={(event) => setSearchQuery(event.target.value)}
                                    className="h-12 w-full border-none bg-transparent pl-12 pr-4 text-base text-white outline-none placeholder:text-zinc-600 sm:h-14 sm:pl-14 sm:pr-6 sm:text-lg"
                                />
                            </div>
                        </div>

                        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:justify-center sm:overflow-visible">
                            {CATEGORIES.map((category) => {
                                const Icon = category.icon;
                                const isActive = activeCategory === category.id;
                                return (
                                    <button
                                        key={category.id}
                                        type="button"
                                        onClick={() => setActiveCategory(category.id)}
                                        className={cn(
                                            "inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition-all duration-300",
                                            isActive
                                                ? "bg-white text-black shadow-[0_0_20px_rgba(255,255,255,0.3)] scale-105"
                                                : "border border-white/10 bg-zinc-900/40 text-zinc-400 hover:bg-zinc-800 hover:text-white hover:border-white/20"
                                        )}
                                    >
                                        <Icon className="h-4 w-4" />
                                        {category.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ════════════ FAQ ACCORDIONS ════════════ */}
                <section className="relative bg-black pb-20 md:pb-32">
                    <div className="container mx-auto max-w-4xl px-5 sm:px-6">
                        <div className="space-y-4">
                            <AnimatePresence mode="popLayout">
                                {filteredItems.map((item, index) => {
                                    const isOpen = activeFaqId === item.id;
                                    const isSpecial = item.id === "location-filter";

                                    return (
                                        <motion.article
                                            key={item.id}
                                            id={item.id}
                                            layout
                                            initial={isLite ? false : { opacity: 0, y: 20 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, scale: 0.98 }}
                                            transition={{ duration: 0.3, delay: isLite ? 0 : index * 0.05 }}
                                            className={cn(
                                                "scroll-mt-28 overflow-hidden rounded-[20px] border transition-all duration-500 md:scroll-mt-32 md:rounded-[24px]",
                                                isOpen
                                                    ? "border-white/30 bg-zinc-900/80 shadow-[0_10px_40px_-10px_rgba(255,255,255,0.1)]"
                                                    : "border-white/10 bg-zinc-900/40 hover:bg-zinc-900/60 hover:border-white/20",
                                                isSpecial && !isOpen && "border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/10 hover:border-emerald-500/30",
                                                isSpecial && isOpen && "border-emerald-500/40 bg-zinc-900/80 shadow-[0_10px_40px_-10px_rgba(16,185,129,0.15)]"
                                            )}
                                        >
                                            <button
                                                type="button"
                                                className="group flex w-full items-center justify-between gap-4 px-4 py-5 text-left sm:px-6 md:gap-6 md:px-8 md:py-6"
                                                aria-expanded={isOpen}
                                                onClick={() => setActiveFaqId((current) => (current === item.id ? "" : item.id))}
                                            >
                                                <div className="flex min-w-0 flex-1 items-center gap-4">
                                                    {isSpecial ? <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-400 group-hover:scale-110 transition-transform" /> : null}
                                                    <span className={cn(
                                                        "text-lg font-bold transition-colors duration-300",
                                                        isOpen ? "text-white" : "text-zinc-300 group-hover:text-white"
                                                    )}>
                                                        {item.question}
                                                    </span>
                                                </div>
                                                <div className={cn(
                                                    "shrink-0 h-8 w-8 rounded-full flex items-center justify-center border transition-all duration-500",
                                                    isOpen ? "border-white/20 bg-white/10 rotate-180" : "border-white/10 bg-white/5 group-hover:bg-white/10 group-hover:border-white/20"
                                                )}>
                                                    <ChevronDown className="h-4 w-4 text-white" />
                                                </div>
                                            </button>

                                            <AnimatePresence initial={false}>
                                                {isOpen && (
                                                    <motion.div
                                                        initial={{ height: 0, opacity: 0 }}
                                                        animate={{ height: "auto", opacity: 1 }}
                                                        exit={{ height: 0, opacity: 0 }}
                                                        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                                                        className="overflow-hidden"
                                                    >
                                                            <div className="px-4 pb-5 pt-1 sm:px-6 sm:pb-6 md:px-8 md:pb-8 md:pt-2">
                                                                <div className="h-px w-full bg-gradient-to-r from-transparent via-white/10 to-transparent mb-6" />
                                                            <p className="text-sm font-medium leading-7 text-zinc-400 sm:text-base sm:leading-relaxed">
                                                                {item.answer}
                                                            </p>
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </motion.article>
                                    );
                                })}
                            </AnimatePresence>
                            
                            {filteredItems.length === 0 && (
                                <motion.div 
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="text-center py-12"
                                >
                                    <p className="text-zinc-500 font-medium">Sonuç bulunamadı. Başka bir arama deneyin.</p>
                                </motion.div>
                            )}
                        </div>
                    </div>
                </section>

                {/* ════════════ CTA BOTTOM ════════════ */}
                <section className="relative flex items-center justify-center overflow-hidden border-t border-white/5 bg-black py-20 md:py-32">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.08),transparent_42%)] opacity-80 mix-blend-overlay" />
                    
                    <div className="relative z-10 flex max-w-3xl flex-col items-center gap-6 px-5 text-center sm:px-6 md:gap-8">
                        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-zinc-400">
                            Hâlâ sorunuz mu var?
                        </div>
                        <h2 className="text-4xl md:text-5xl font-bold tracking-tighter text-white">Bizimle İletişime Geçin</h2>
                        <p className="text-lg text-zinc-400">
                            Yardımcı olmaktan mutluluk duyarız.
                        </p>
                        <div className="mt-2 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:gap-4">
                             <a href="mailto:support@zakrom.com" className="group relative inline-flex items-center justify-center overflow-hidden rounded-full bg-white px-8 py-4 text-sm font-bold text-black transition-transform hover:scale-105">
                                  <span className="relative z-10">Destek Talebi Aç</span>
                             </a>
                        </div>
                    </div>
                </section>

            </main>

            <MarketingFooter />
        </div>
    );
}
