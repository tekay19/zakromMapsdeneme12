"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, AnimatePresence } from "framer-motion";
import { ArrowRight, CheckCircle2, Sparkles, Zap, ChevronDown, ShieldCheck } from "lucide-react";

import MarketingFooter from "@/components/marketing/MarketingFooter";
import SiteHeader from "@/components/marketing/SiteHeader";
import { useMotionBudget } from "@/hooks/useMotionBudget";
import {
    getExportEmailPolicyText,
    getSearchCreditCost,
    getSearchPageCreditCost,
    getStandardExportCreditCost,
    getStructuredExportCreditCost,
    getUnlockContactCreditCost,
    SUBSCRIPTION_PLANS,
} from "@/lib/constants/pricing";
import { toPublicAppUrl } from "@/lib/public-app-url";
import { cn } from "@/lib/utils";

const VP = { once: true, amount: 0.15 } as const;

const PLAN_COMPARISON = [
    { label: "Aylık kredi", values: ["50", "500", "2,500", "7,500"] },
    { label: "Email enrichment", values: ["Yok", "Opsiyonel", "Var", "Var"] },
    { label: "Görsel export", values: ["Yok", "Yok", "PNG / PDF", "PNG / PDF"] },
    { label: "API erişimi", values: ["Yok", "Yok", "Yok", "Var"] },
    { label: "En uygun ekip", values: ["Test", "Küçük ekip", "Büyüyen ekip", "Yoğun operasyon"] },
];

const CREDIT_ITEMS = [
    { label: "Arama", desc: "Grid tarama başlatma" },
    { label: "Pagination", desc: "Sayfa yükleme ve cache hit" },
    { label: "Email unlock", desc: "Kayıt başına iletişim açma" },
    { label: "Structured export", desc: "CSV / XLSX / JSON başına" },
    { label: "Visual export", desc: "PNG / PDF export" },
];

const PRICING_HIGHLIGHTS = [
    { label: "Arama maliyeti", value: `${getSearchCreditCost()} kredi`, icon: Zap },
    { label: "Unlock maliyeti", value: `${getUnlockContactCreditCost(1)} kredi`, icon: ShieldCheck },
    { label: "Teslim formatı", value: "CRM'ye hazır", icon: Sparkles },
];

export default function PricingPageClient() {
    const { budget, isLite } = useMotionBudget();
    const { scrollY } = useScroll();
    const heroOpacity = useTransform(scrollY, [0, 500], [1, 0]);
    const heroY = useTransform(scrollY, [0, 500], [0, 150]);

    const creditValues = [
        `${getSearchCreditCost()} kredi`,
        `${getSearchPageCreditCost()} kredi`,
        `${getUnlockContactCreditCost(1)} kredi`,
        `${getStructuredExportCreditCost(1)} kredi`,
        `${getStandardExportCreditCost()} kredi`,
    ];

    return (
        <div data-motion={budget} className="bg-black min-h-screen text-white selection:bg-white selection:text-black">
            <SiteHeader />

            <main>
                {/* ════════════ CINEMATIC HERO ════════════ */}
                <section className="relative flex min-h-[50svh] flex-col items-center justify-center overflow-hidden pt-24 pb-10 md:min-h-[70vh] md:pt-32 md:pb-16">
                    {/* Abstract ambient backdrop */}
                    <div className="absolute inset-0 pointer-events-none">
                        <div className="absolute -top-1/4 left-1/4 h-[600px] w-[600px] rounded-full bg-indigo-500/16 blur-[120px] mix-blend-screen animate-pulse-ring" />
                        <div className="absolute right-[16%] top-1/2 h-[500px] w-[500px] rounded-full bg-cyan-400/10 blur-[150px] mix-blend-screen" />
                        <div className="absolute bottom-[-120px] left-[12%] h-[320px] w-[320px] rounded-full bg-emerald-400/8 blur-[110px] mix-blend-screen" />
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.08),transparent_38%)] opacity-80 mix-blend-overlay pointer-events-none" />
                        {/* Stark horizontal light ray */}
                        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent shadow-[0_0_20px_rgba(255,255,255,0.3)]" />
                    </div>

                    <motion.div 
                        style={isLite ? {} : { opacity: heroOpacity, y: heroY }}
                        className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center gap-6 px-5 text-center sm:px-6 md:gap-8"
                    >
                        <motion.div 
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1.5 px-4 text-xs font-semibold uppercase tracking-widest text-zinc-300 backdrop-blur-md"
                        >
                            <Sparkles className="h-3 w-3 text-white" />
                            Limitsiz Ölçeklenme
                        </motion.div>

                        <motion.h1 
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                            className="text-4xl font-bold tracking-tighter text-white leading-[1.05] sm:text-5xl md:text-7xl lg:text-8xl"
                        >
                            İhtiyacın Kadar. <br />
                            Sürpriz Yok.
                        </motion.h1>

                        <motion.p 
                            initial={isLite ? false : { opacity: 0, y: 30 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className="max-w-2xl text-base font-medium leading-relaxed text-zinc-400 sm:text-lg md:text-xl"
                        >
                            Kredi tabanlı sistem ile statik listelere değil, anlık çekilen güncel verilere ödeme yapın.
                        </motion.p>
                        <motion.div
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
                            className="grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3"
                        >
                            {PRICING_HIGHLIGHTS.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <div
                                        key={item.label}
                                        className="rounded-[24px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.10),rgba(255,255,255,0.04))] px-4 py-4 backdrop-blur-md"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/12 bg-white/8 text-white">
                                                <Icon className="h-4 w-4" />
                                            </div>
                                            <div className="text-left">
                                                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{item.label}</p>
                                                <p className="mt-1 text-sm font-semibold text-white">{item.value}</p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </motion.div>
                    </motion.div>
                </section>

                {/* ════════════ PLANS GRID ════════════ */}
                <section className="relative bg-[radial-gradient(circle_at_top,rgba(79,70,229,0.16),transparent_24%),radial-gradient(circle_at_84%_18%,rgba(16,185,129,0.12),transparent_22%),black] py-14 md:py-24">
                    <div className="container mx-auto px-5 sm:px-6">
                        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
                            {SUBSCRIPTION_PLANS.map((plan, index) => {
                                // Assign colors depending on index to match Landing Page Bento colors
                                const colors = [
                                    "from-emerald-500/18 via-emerald-500/[0.08]",
                                    "from-indigo-500/18 via-indigo-500/[0.08]",
                                    "from-violet-500/22 via-violet-500/[0.10]",
                                    "from-amber-500/18 via-amber-500/[0.08]"
                                ];
                                const shellColors = [
                                    "border-emerald-400/18 bg-[linear-gradient(180deg,rgba(6,95,70,0.26),rgba(9,14,23,0.72))] shadow-[0_26px_80px_-34px_rgba(16,185,129,0.28)]",
                                    "border-indigo-400/18 bg-[linear-gradient(180deg,rgba(55,48,163,0.28),rgba(9,14,23,0.72))] shadow-[0_26px_80px_-34px_rgba(79,70,229,0.28)]",
                                    "border-violet-300/28 bg-[linear-gradient(180deg,rgba(139,92,246,0.30),rgba(12,14,24,0.78))] shadow-[0_28px_90px_-30px_rgba(167,139,250,0.34)]",
                                    "border-amber-400/18 bg-[linear-gradient(180deg,rgba(146,64,14,0.26),rgba(9,14,23,0.72))] shadow-[0_26px_80px_-34px_rgba(245,158,11,0.26)]"
                                ];
                                const buttonColors = [
                                    "bg-emerald-500 hover:bg-emerald-600 shadow-[0_0_20px_rgba(16,185,129,0.3)]",
                                    "bg-indigo-500 hover:bg-indigo-600 shadow-[0_0_20px_rgba(99,102,241,0.3)]",
                                    "bg-white text-black hover:bg-zinc-200 shadow-[0_0_30px_rgba(255,255,255,0.4)]", // Most popular
                                    "bg-amber-500 hover:bg-amber-600 shadow-[0_0_20px_rgba(245,158,11,0.3)]"
                                ];
                                
                                return (
                                    <motion.article
                                        key={plan.id}
                                        initial={isLite ? false : { opacity: 0, y: 30 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={VP}
                                        transition={{ duration: 0.5, delay: isLite ? 0 : index * 0.1, ease: [0.22, 1, 0.36, 1] }}
                                        className={cn(
                                            "relative overflow-hidden rounded-[32px] border transition-all duration-500 group flex flex-col",
                                            plan.highlight 
                                                ? `${shellColors[index % shellColors.length]} md:-translate-y-4` 
                                                : `${shellColors[index % shellColors.length]} hover:-translate-y-2`
                                        )}
                                    >
                                        <div className={cn("absolute inset-0 bg-gradient-to-br to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500", colors[index % colors.length])} />
                                        <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent opacity-70" />
                                        
                                        {/* Highlight Badge */}
                                        {plan.highlight && (
                                            <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-white text-black px-4 py-1.5 rounded-b-xl text-[10px] font-bold uppercase tracking-widest shadow-[0_10px_20px_rgba(255,255,255,0.2)]">
                                                En Popüler
                                            </div>
                                        )}

                                        <div className="relative z-10 flex flex-1 flex-col p-6 pt-10 sm:p-8">
                                            <h3 className="text-2xl font-bold text-white mb-2">{plan.name}</h3>
                                            <p className="mb-8 h-10 text-sm text-zinc-300/80">{plan.description}</p>
                                            
                                            <div className="mb-8">
                                                <span className="text-5xl font-bold tracking-tighter text-white">
                                                    {plan.price === 0 ? "Free" : `$${plan.price}`}
                                                </span>
                                                {plan.price > 0 && <span className="text-zinc-500 ml-2">/ay</span>}
                                                <div className="mt-2 text-sm font-medium text-white/60">
                                                    <span className="text-white">{plan.credits.toLocaleString()}</span> kredi dahil
                                                </div>
                                            </div>

                                            <div className="flex-1">
                                                <ul className="space-y-4">
                                                    {plan.features.map((feature) => (
                                                        <li key={feature} className="flex items-start gap-3 text-sm text-zinc-100/88 leading-relaxed">
                                                            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-white/80" />
                                                            {feature}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>

                                            <div className="mt-8 pt-6 border-t border-white/10">
                                                <Link
                                                    href={
                                                        plan.price === 0
                                                            ? toPublicAppUrl("/auth/signup")
                                                            : toPublicAppUrl(`/dashboard/settings?upgrade=${plan.id}`)
                                                    }
                                                    className={cn(
                                                        "flex w-full items-center justify-center gap-2 rounded-full py-4 text-sm font-bold transition-all",
                                                        plan.highlight 
                                                            ? buttonColors[2] 
                                                            : "bg-white/5 text-white border border-white/10 hover:bg-white/10"
                                                    )}
                                                >
                                                    {plan.price === 0 ? "Ücretsiz Başla" : "Planı Seç"}
                                                    <ArrowRight className="h-4 w-4" />
                                                </Link>
                                            </div>
                                        </div>
                                    </motion.article>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ════════════ CREDIT USAGE EXPLAINER ════════════ */}
                <section className="relative border-t border-white/5 bg-[radial-gradient(circle_at_top,rgba(79,70,229,0.14),transparent_28%),black] py-14 md:py-24">
                    <div className="container mx-auto px-5 sm:px-6">
                        <div className="max-w-3xl mx-auto text-center mb-16">
                            <h2 className="text-4xl font-bold tracking-tighter text-white mb-4">Şeffaf Kredi Tüketimi</h2>
                            <p className="text-zinc-400">Gizli maliyet veya sürpriz limitler yok. Tüm hesaplamalar açıkça paylaşıldı.</p>
                        </div>

                        <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-5">
                            {CREDIT_ITEMS.map((item, i) => (
                                <motion.div
                                    key={item.label}
                                    initial={isLite ? false : { opacity: 0, y: 20 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={VP}
                                    transition={{ duration: 0.4, delay: i * 0.1 }}
                                    className={cn(
                                        "relative flex flex-col rounded-3xl p-6 transition-colors",
                                        [
                                            "border border-emerald-400/15 bg-[linear-gradient(180deg,rgba(16,185,129,0.12),rgba(10,10,10,0.64))]",
                                            "border border-indigo-400/15 bg-[linear-gradient(180deg,rgba(99,102,241,0.12),rgba(10,10,10,0.64))]",
                                            "border border-violet-400/15 bg-[linear-gradient(180deg,rgba(167,139,250,0.12),rgba(10,10,10,0.64))]",
                                            "border border-cyan-400/15 bg-[linear-gradient(180deg,rgba(34,211,238,0.12),rgba(10,10,10,0.64))]",
                                            "border border-amber-400/15 bg-[linear-gradient(180deg,rgba(245,158,11,0.12),rgba(10,10,10,0.64))]",
                                        ][i]
                                    )}
                                >
                                    <div className="text-xs font-bold uppercase tracking-widest text-zinc-500 mb-4">{item.label}</div>
                                    <div className="text-xl font-bold text-white mb-2">{creditValues[i]}</div>
                                    <p className="text-sm text-zinc-400">{item.desc}</p>
                                </motion.div>
                            ))}
                        </div>
                        <p className="mx-auto mt-4 max-w-4xl text-center text-sm text-zinc-400">
                            {getExportEmailPolicyText()}
                        </p>
                    </div>
                </section>

                {/* ════════════ COMPARISON TABLE ════════════ */}
                <section className="relative border-t border-white/5 bg-zinc-950/50 py-16 md:py-32">
                    <div className="container mx-auto px-5 sm:px-6">
                        <div className="max-w-3xl mx-auto text-center mb-16">
                            <h2 className="text-4xl font-bold tracking-tighter text-white mb-4">Detaylı Karşılaştırma</h2>
                            <p className="text-zinc-400">Tüm planların teknik ve limitasyon farklarını detaylıca inceleyin.</p>
                        </div>

                        <div className="max-w-6xl mx-auto overflow-hidden rounded-3xl border border-white/10 bg-black backdrop-blur-3xl shadow-2xl">
                            <div className="overflow-x-auto">
                                <table className="min-w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-white/10 bg-white/5">
                                            <th className="px-8 py-6 font-semibold text-zinc-400 text-sm tracking-wider uppercase">Özellikler</th>
                                            {SUBSCRIPTION_PLANS.map((plan) => (
                                                <th key={plan.id} className="px-6 py-6 font-bold text-white text-base">
                                                    {plan.name}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {PLAN_COMPARISON.map((row) => (
                                            <tr key={row.label} className="hover:bg-white/[0.02] transition-colors">
                                                <td className="px-8 py-5 text-sm font-medium text-white">{row.label}</td>
                                                {row.values.map((value, index) => (
                                                    <td key={`${row.label}-${index}`} className="px-6 py-5 text-sm text-zinc-400 whitespace-nowrap">
                                                        {value}
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </section>

            </main>

            <MarketingFooter />
        </div>
    );
}
