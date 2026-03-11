"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ArrowRight, ShieldCheck, Search, Sparkles, HelpCircle, CreditCard, Zap, Lock, Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import SiteHeader from "@/components/marketing/SiteHeader";
import { FAQ_ITEMS } from "@/lib/marketing/landing-content";
import { useMotionBudget } from "@/hooks/useMotionBudget";

const CATEGORIES = [
    { id: "all", label: "Tümü", icon: Sparkles },
    { id: "platform", label: "Platform", icon: HelpCircle },
    { id: "credits", label: "Krediler", icon: CreditCard },
    { id: "features", label: "Özellikler", icon: Zap },
    { id: "security", label: "Güvenlik", icon: Lock },
    { id: "ai", label: "AI & Teknoloji", icon: Bot },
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
    "business-guvenlik": "security",
    "yapay-zeka-entegrasyonu": "ai",
    "manuel-fark": "ai",
    "lead-kalitesi": "ai",
    "location-filter": "features",
};

const LOCATION_FAQ: typeof FAQ_ITEMS[0] = {
    id: "location-filter",
    question: "Arama sonuçlarında hedeflediğim şehir veya semt dışından işletmeler çıkıyor mu?",
    answer: "Hayır. Zakrom, 'Strict Location Filtering' teknolojisi ile çalışır. Aradığınız veya hedeflediğiniz lokasyon dışında kalan tüm sonuçları, adres verisini analiz ederek filtreler. Google Maps bazen yakın çevre sonuçlarını döndürse de, Zakrom bunları sizin için temizler. Böylece listeniz %100 hedeflediğiniz lokasyona ait olur.",
};

const ALL_FAQ_ITEMS = [LOCATION_FAQ, ...FAQ_ITEMS];

export default function FAQPageClient() {
    const [activeFaqId, setActiveFaqId] = useState<string>("");
    const [activeCategory, setActiveCategory] = useState("all");
    const [searchQuery, setSearchQuery] = useState("");
    const { isLite } = useMotionBudget();

    const filteredItems = ALL_FAQ_ITEMS.filter((item) => {
        const matchesCategory = activeCategory === "all" || CATEGORY_MAP[item.id] === activeCategory;
        const matchesSearch = !searchQuery || item.question.toLowerCase().includes(searchQuery.toLowerCase()) || item.answer.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesCategory && matchesSearch;
    });

    return (
        <div className="min-h-screen bg-background text-foreground selection:bg-primary/20 relative overflow-x-hidden font-sans">
            <div className="fixed inset-0 bg-mesh opacity-45 pointer-events-none z-0" />
            <div className={cn(
                "fixed -top-32 left-1/4 w-[600px] h-[600px] rounded-full bg-primary/20 blur-[150px] pointer-events-none z-0",
                !isLite && "public-orb-float"
            )} />
            <div className={cn(
                "fixed -bottom-24 right-1/4 w-[500px] h-[500px] rounded-full bg-accent/20 blur-[130px] pointer-events-none z-0",
                !isLite && "public-orb-float [animation-delay:-3s]"
            )} />

            <SiteHeader />

            <main className="relative z-10 pt-32 pb-24">
                <div className="container-fluid max-w-4xl">
                    {/* Hero */}
                    <motion.div
                        initial={isLite ? false : { opacity: 0, y: 30 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6 }}
                        className="mb-16 text-center"
                    >
                        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-border/10 mb-6">
                            <HelpCircle className="w-4 h-4 text-primary" />
                            <span className="type-caption text-foreground/75">YARDIM MERKEZİ</span>
                        </div>
                        <h1 className="type-h1 text-glow mb-4">
                            Sıkça Sorulan Sorular
                        </h1>
                        <p className="type-subtitle text-foreground/60 max-w-lg mx-auto">
                            Zakrom hakkında merak ettiğin her şey burada. Aradığını hızlıca bul.
                        </p>
                    </motion.div>

                    {/* Search */}
                    <motion.div
                        initial={isLite ? false : { opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.1 }}
                        className="mb-8"
                    >
                        <div className="relative group">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-foreground/30 group-focus-within:text-primary transition-colors" />
                            <input
                                type="text"
                                placeholder="Soru veya anahtar kelime ara..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full h-14 pl-12 pr-4 rounded-2xl bg-white/5 border border-border/10 text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10 transition-all"
                            />
                        </div>
                    </motion.div>

                    {/* Category Filters */}
                    <motion.div
                        initial={isLite ? false : { opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.2 }}
                        className="flex flex-wrap gap-2 mb-10 justify-center"
                    >
                        {CATEGORIES.map((cat) => {
                            const Icon = cat.icon;
                            const isActive = activeCategory === cat.id;
                            return (
                                <button
                                    key={cat.id}
                                    onClick={() => setActiveCategory(cat.id)}
                                    className={cn(
                                        "inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all",
                                        isActive
                                            ? "bg-primary text-white shadow-lg shadow-primary/25"
                                            : "bg-white/5 border border-border/10 text-foreground/70 hover:bg-white/10"
                                    )}
                                >
                                    <Icon className="w-4 h-4" />
                                    {cat.label}
                                </button>
                            );
                        })}
                    </motion.div>

                    {/* FAQ Items */}
                    <div className="space-y-3">
                        <AnimatePresence mode="popLayout">
                            {filteredItems.map((item, index) => {
                                const isOpen = activeFaqId === item.id;
                                const isSpecial = item.id === "location-filter";
                                return (
                                    <motion.article
                                        key={item.id}
                                        layout
                                        initial={isLite ? false : { opacity: 0, y: 16 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                        transition={{ duration: 0.3, delay: isLite ? 0 : index * 0.03 }}
                                        className={cn(
                                            "rounded-2xl border overflow-hidden transition-all duration-300",
                                            isOpen
                                                ? "bg-white/[0.08] shadow-2xl shadow-primary/20 border-primary/40 -translate-y-1 scale-[1.02]"
                                                : "bg-white/[0.02] hover:bg-white/[0.06] border-border/10 hover:-translate-y-0.5 hover:shadow-lg shadow-black/5 hover:shadow-primary/5",
                                            isSpecial && !isOpen && "border-emerald-500/30 bg-emerald-500/[0.04] shadow-md shadow-emerald-500/5 hover:shadow-emerald-500/15"
                                        )}
                                    >
                                        <button
                                            className="w-full px-6 py-5 text-left flex items-center justify-between gap-4 focus:outline-none group"
                                            aria-expanded={isOpen}
                                            onClick={() => setActiveFaqId((c) => (c === item.id ? "" : item.id))}
                                        >
                                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                                {isSpecial && <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />}
                                                <span className="text-base font-semibold text-foreground/90 group-hover:text-foreground transition-colors">
                                                    {item.question}
                                                </span>
                                            </div>
                                            <motion.div
                                                animate={{ rotate: isOpen ? 180 : 0 }}
                                                transition={{ duration: 0.2 }}
                                                className="shrink-0"
                                            >
                                                <ChevronDown className="w-5 h-5 text-foreground/40" />
                                            </motion.div>
                                        </button>

                                        <AnimatePresence>
                                            {isOpen && (
                                                <motion.div
                                                    initial={{ height: 0, opacity: 0 }}
                                                    animate={{ height: "auto", opacity: 1 }}
                                                    exit={{ height: 0, opacity: 0 }}
                                                    transition={{ duration: 0.3, ease: "easeInOut" }}
                                                    className="overflow-hidden"
                                                >
                                                    <div className="px-6 pb-6">
                                                        <div className="h-px bg-gradient-to-r from-transparent via-border/10 to-transparent mb-4" />
                                                        <p className="text-base text-foreground/65 leading-relaxed">
                                                            {item.answer}
                                                        </p>

                                                        {isSpecial && (
                                                            <div className="mt-5 p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/15 font-mono text-xs text-foreground/60">
                                                                <div className="flex items-center gap-2 mb-2 text-emerald-400 uppercase tracking-widest font-bold text-[10px]">
                                                                    <Search className="w-3 h-3" />
                                                                    Strict Location Filter
                                                                </div>
                                                                <p>
                                                                    System enforces strict substring matching on <code className="text-emerald-300">formatted_address</code>.
                                                                    Results not containing the target city string are automatically discarded.
                                                                </p>
                                                            </div>
                                                        )}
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
                                className="text-center py-16"
                            >
                                <Search className="w-12 h-12 text-foreground/20 mx-auto mb-4" />
                                <p className="text-foreground/50 text-lg font-medium">Sonuç bulunamadı</p>
                                <p className="text-foreground/30 text-sm mt-1">Farklı bir anahtar kelime deneyin.</p>
                            </motion.div>
                        )}
                    </div>

                    {/* CTA */}
                    <motion.div
                        initial={isLite ? false : { opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.5 }}
                        className="mt-20 text-center"
                    >
                        <div className="rounded-2xl border border-border/10 bg-gradient-to-r from-primary/10 to-accent/10 p-8 md:p-12">
                            <h3 className="type-h2 mb-3">Hala sorun mu var?</h3>
                            <p className="type-body text-foreground/60 mb-6 max-w-md mx-auto">
                                Aradığın cevabı bulamadıysan bize ulaş. En kısa sürede yardımcı olalım.
                            </p>
                            <Link
                                href="/auth/signup"
                                className="h-12 px-6 rounded-xl bg-primary text-white font-bold inline-flex items-center gap-2 hover:bg-primary/90 transition-colors glow-primary"
                            >
                                Hemen Başla <ArrowRight className="w-4 h-4" />
                            </Link>
                        </div>
                    </motion.div>
                </div>
            </main>

            <footer className="border-t border-border/10 bg-background relative z-10 py-12">
                <div className="container-fluid text-center">
                    <p className="text-foreground/40 text-sm">&copy; 2026 Zakrom. Lead Intelligence.</p>
                </div>
            </footer>
        </div>
    );
}
