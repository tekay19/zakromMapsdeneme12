"use client";

import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import {
    ArrowRight,
    BookOpen,
    Database,
    FileSpreadsheet,
    Layers,
    Mail,
    ShieldCheck,
    Sparkles,
    Target,
    Workflow,
} from "lucide-react";

import MarketingFooter from "@/components/marketing/MarketingFooter";
import SiteHeader from "@/components/marketing/SiteHeader";
import { useMotionBudget } from "@/hooks/useMotionBudget";
import { toPublicAppUrl } from "@/lib/public-app-url";

const VP = { once: true, amount: 0.15 } as const;
const guideSignupHref = toPublicAppUrl("/auth/signup");

const QUICK_START_GUIDES = [
    {
        icon: Target,
        tag: "Baslangic",
        title: "Ilk hedef listeyi kur",
        description: "Sehir, kategori ve filtreleri sec. Ilk tarama akisini 10 dakika icinde ayağa kaldir.",
        accent: "from-emerald-500/18 via-emerald-500/[0.08]",
    },
    {
        icon: Layers,
        tag: "Operasyon",
        title: "Enrichment ve export'u tekle",
        description: "Email, website, skor ve export formatini ayni operasyonda toplu yonet.",
        accent: "from-indigo-500/18 via-indigo-500/[0.08]",
    },
    {
        icon: BookOpen,
        tag: "Teslim",
        title: "Ekibe hazir akisi yay",
        description: "Kayitlari CRM veya spreadsheet akisina temiz bir teslim standardi ile aktar.",
        accent: "from-violet-500/18 via-violet-500/[0.08]",
    },
];

const WORKFLOW_STEPS = [
    {
        id: "source",
        step: "01",
        title: "Kaynak ve segment sec",
        description: "Ilce, sehir, sektor ve kalite araligini secerek taramayi dogru kapsamla baslat.",
        bullets: ["Sehir + kategori yaz", "Filtreyi daralt", "Gereksiz sonuclari en basta ele"],
        icon: Database,
        accent: "from-cyan-400/18 to-indigo-500/18",
    },
    {
        id: "enrich",
        step: "02",
        title: "Kaydi zenginlestir",
        description: "Email, website, rating ve sinyal alanlarini ayni kayitta toparla. Boylece ekip tekrar veri temizlemez.",
        bullets: ["Email unlock mantigini kontrol et", "Skor ve sinyal alanlarini oku", "Eksik kayitlari ayir"],
        icon: Mail,
        accent: "from-emerald-400/18 to-cyan-400/18",
    },
    {
        id: "deliver",
        step: "03",
        title: "Teslim formatini netlestir",
        description: "CRM, Sheets ya da operasyon aracina gidecek kolon yapisini en basta sabitle. Teslim kopmasin.",
        bullets: ["CSV/XLSX/JSON sec", "Kolon standardini koru", "Ekibe ayni formatta teslim et"],
        icon: FileSpreadsheet,
        accent: "from-violet-400/18 to-indigo-500/18",
    },
    {
        id: "scale",
        step: "04",
        title: "Akisi olcekle",
        description: "Ayni sorguyu ekip icinde tekrar kurulmadan kullanilabilir bir playbook haline getir.",
        bullets: ["Kaydet ve tekrar kullan", "Ekibe not birak", "Basarili sorgulari sabitle"],
        icon: Workflow,
        accent: "from-amber-400/18 to-orange-500/18",
    },
];

const CHECKLIST_ITEMS = [
    "Arama terimini sehre gore daralt.",
    "Kategori seciminde fazla genis kalma.",
    "Ilk sayfada kalite sinyallerini kontrol et.",
    "Unlock islemini sadece gerekli kayitlarda kullan.",
    "Export formatini CRM kolonlarina gore sabitle.",
    "Teslim oncekine benzemiyorsa yeni template olustur.",
];

const PLAYBOOKS = [
    {
        title: "Sales ekibi icin hizli liste",
        description: "Dakikalar icinde ilk prospect listesini kurup telefon ve e-posta odakli teslim hazirla.",
    },
    {
        title: "Ajans icin tekrar kullanilabilir template",
        description: "Her musteri icin yeniden kurmak yerine filtre, enrichment ve export setini sabitlestir.",
    },
    {
        title: "Growth ekibi icin sinyal odakli tarama",
        description: "Yalnizca kalitesi yuksek ve aksiyon alinabilir kayitlara giden segmentler olustur.",
    },
];

export default function GuidesPageClient() {
    const { budget, isLite } = useMotionBudget();
    const { scrollY } = useScroll();
    const heroOpacity = useTransform(scrollY, [0, 420], [1, 0]);
    const heroY = useTransform(scrollY, [0, 420], [0, 110]);

    return (
        <div data-motion={budget} className="min-h-screen bg-black text-white selection:bg-white selection:text-black">
            <SiteHeader />

            <main>
                <section className="relative flex min-h-[48svh] flex-col items-center justify-center overflow-hidden px-5 pb-10 pt-24 sm:px-6 md:min-h-[62vh] md:pb-14 md:pt-32">
                    <div className="pointer-events-none absolute inset-0">
                        <div className="absolute left-[14%] top-6 h-[320px] w-[320px] rounded-full bg-indigo-500/14 blur-[110px]" />
                        <div className="absolute bottom-[-120px] right-[10%] h-[360px] w-[360px] rounded-full bg-cyan-400/10 blur-[120px]" />
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.08),transparent_38%)] opacity-85 mix-blend-overlay" />
                        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                    </div>

                    <motion.div
                        style={isLite ? {} : { opacity: heroOpacity, y: heroY }}
                        className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center gap-6 text-center md:gap-8"
                    >
                        <motion.div
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-300 backdrop-blur-md"
                        >
                            <BookOpen className="h-3.5 w-3.5 text-white" />
                            Guides
                        </motion.div>

                        <motion.h1
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                            className="max-w-4xl text-4xl font-bold leading-[1.03] tracking-[-0.05em] text-white sm:text-5xl md:text-6xl lg:text-7xl"
                        >
                            Sistemi kur.
                            <br />
                            Temizle.
                            <br />
                            Ekibe hazirla.
                        </motion.h1>

                        <motion.p
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
                            className="max-w-3xl text-base font-medium leading-7 text-zinc-400 sm:text-lg sm:leading-8"
                        >
                            Bu sayfa Zakrom'u sifirdan nasil kuracagini, ilk taramayi nasil yapacagini ve sonucu ekibe nasil temiz teslim edecegini gercek kullanim akisiyla anlatir.
                        </motion.p>

                        <motion.div
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.8, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
                            className="grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3"
                        >
                            {[
                                { label: "Ilk tarama", value: "10 dakika" },
                                { label: "Teslim standardi", value: "CRM'ye hazir" },
                                { label: "Ekip akisi", value: "Tek panel" },
                            ].map((item) => (
                                <div
                                    key={item.label}
                                    className="rounded-[24px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.10),rgba(255,255,255,0.04))] px-4 py-4 backdrop-blur-md"
                                >
                                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{item.label}</p>
                                    <p className="mt-2 text-sm font-semibold text-white">{item.value}</p>
                                </div>
                            ))}
                        </motion.div>
                    </motion.div>
                </section>

                <section className="relative bg-black px-5 py-10 sm:px-6 md:py-16">
                    <div className="mx-auto max-w-6xl">
                        <div className="mb-8 flex flex-col gap-3 md:mb-10">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Hizli baslangic</p>
                            <h2 className="max-w-3xl text-3xl font-semibold tracking-[-0.04em] text-white md:text-5xl">
                                Once bunu kur. Sonra operasyona gec.
                            </h2>
                            <p className="max-w-2xl text-sm leading-7 text-zinc-400 md:text-base">
                                Ilk gun ihtiyacin olan sey tum ozellikler degil; dogru sorgu, dogru filtre ve duzgun bir teslim standardidir.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                            {QUICK_START_GUIDES.map((guide, index) => {
                                const Icon = guide.icon;
                                return (
                                    <motion.article
                                        key={guide.title}
                                        initial={isLite ? false : { opacity: 0, y: 24 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={VP}
                                        transition={{ duration: 0.45, delay: isLite ? 0 : index * 0.08 }}
                                        className="group relative overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-white/20 md:p-7"
                                    >
                                        <div className={`absolute inset-0 bg-gradient-to-br ${guide.accent} to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100`} />
                                        <div className="relative z-10">
                                            <div className="flex items-center justify-between">
                                                <div className="flex h-12 w-12 items-center justify-center rounded-[18px] border border-white/10 bg-white/8 text-white">
                                                    <Icon className="h-5 w-5" />
                                                </div>
                                                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                                                    {guide.tag}
                                                </span>
                                            </div>
                                            <h3 className="mt-6 text-2xl font-semibold tracking-[-0.03em] text-white">{guide.title}</h3>
                                            <p className="mt-3 text-sm leading-7 text-zinc-400">{guide.description}</p>
                                        </div>
                                    </motion.article>
                                );
                            })}
                        </div>
                    </div>
                </section>

                <section className="relative border-t border-white/5 bg-[radial-gradient(circle_at_top,rgba(79,70,229,0.16),transparent_22%),black] px-5 py-12 sm:px-6 md:py-18">
                    <div className="mx-auto max-w-6xl">
                        <div className="mb-8 flex flex-col gap-3 md:mb-10">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Kullanim akisi</p>
                            <h2 className="max-w-3xl text-3xl font-semibold tracking-[-0.04em] text-white md:text-5xl">
                                Zakrom'u gunluk operasyon gibi kullan.
                            </h2>
                            <p className="max-w-2xl text-sm leading-7 text-zinc-400 md:text-base">
                                Mantik basit: once kaynaga dokun, sonra kaydi temizle, sonra teslimi standartlastir. En verimli akis bu.
                            </p>
                        </div>

                        <div className="space-y-4 md:space-y-5">
                            {WORKFLOW_STEPS.map((step, index) => {
                                const Icon = step.icon;
                                return (
                                    <motion.article
                                        key={step.id}
                                        initial={isLite ? false : { opacity: 0, y: 26 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={VP}
                                        transition={{ duration: 0.48, delay: isLite ? 0 : index * 0.08 }}
                                        className="grid grid-cols-1 gap-4 overflow-hidden rounded-[30px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.07),rgba(255,255,255,0.03))] p-5 md:grid-cols-[0.22fr_0.78fr] md:gap-6 md:p-7"
                                    >
                                        <div className="rounded-[24px] border border-white/8 bg-black/30 p-4 md:p-5">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                                                    Adim {step.step}
                                                </span>
                                                <div className={`rounded-full bg-gradient-to-r ${step.accent} h-2 w-16`} />
                                            </div>
                                            <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-[18px] border border-white/10 bg-white/8 text-white">
                                                <Icon className="h-5 w-5" />
                                            </div>
                                            <p className="mt-4 text-sm leading-7 text-zinc-400">
                                                Bu adim ekibin tekrar eden isi azaltmasi icin kritik.
                                            </p>
                                        </div>

                                        <div className="flex flex-col justify-between">
                                            <div>
                                                <h3 className="text-2xl font-semibold tracking-[-0.03em] text-white">{step.title}</h3>
                                                <p className="mt-3 max-w-2xl text-sm leading-7 text-zinc-400 md:text-base">
                                                    {step.description}
                                                </p>
                                            </div>

                                            <div className="mt-5 grid gap-3 sm:grid-cols-3">
                                                {step.bullets.map((bullet) => (
                                                    <div
                                                        key={bullet}
                                                        className="rounded-[20px] border border-white/8 bg-white/[0.04] px-4 py-3 text-sm font-medium text-zinc-200"
                                                    >
                                                        {bullet}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </motion.article>
                                );
                            })}
                        </div>
                    </div>
                </section>

                <section className="relative border-t border-white/5 bg-black px-5 py-12 sm:px-6 md:py-18">
                    <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[0.94fr_1.06fr]">
                        <motion.div
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={VP}
                            transition={{ duration: 0.45 }}
                            className="rounded-[30px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-6 md:p-7"
                        >
                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Ilk 30 dakika</p>
                            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-white md:text-4xl">
                                Hangi sirayla ilerlemelisin?
                            </h2>
                            <p className="mt-4 text-sm leading-7 text-zinc-400 md:text-base">
                                En hizli sonuc icin ekipte ayni sirayi kullan. Herkes ayni akistan giderse teslim kalitesi sabit kalir.
                            </p>

                            <div className="mt-6 space-y-3">
                                {CHECKLIST_ITEMS.map((item, index) => (
                                    <div
                                        key={item}
                                        className="flex items-start gap-3 rounded-[20px] border border-white/8 bg-white/[0.04] px-4 py-3"
                                    >
                                        <div className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-white/8 text-[11px] font-semibold text-white">
                                            {index + 1}
                                        </div>
                                        <p className="text-sm leading-6 text-zinc-300">{item}</p>
                                    </div>
                                ))}
                            </div>
                        </motion.div>

                        <motion.div
                            initial={isLite ? false : { opacity: 0, y: 24 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={VP}
                            transition={{ duration: 0.45, delay: isLite ? 0 : 0.08 }}
                            className="rounded-[30px] border border-white/10 bg-[linear-gradient(180deg,rgba(79,70,229,0.10),rgba(255,255,255,0.03))] p-6 md:p-7"
                        >
                            <div className="grid gap-4 sm:grid-cols-2">
                                {[
                                    { title: "Arama paneli", value: "Sehir + kategori + filtre" },
                                    { title: "Enrichment mantigi", value: "Yalnizca gerekli kayitlari ac" },
                                    { title: "Export standardi", value: "CSV / XLSX / JSON" },
                                    { title: "Teslim notu", value: "Ekibe tek format ver" },
                                ].map((item) => (
                                    <div
                                        key={item.title}
                                        className="rounded-[22px] border border-white/8 bg-black/25 px-4 py-4"
                                    >
                                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{item.title}</p>
                                        <p className="mt-3 text-sm font-semibold text-white">{item.value}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-5 rounded-[24px] border border-white/8 bg-white/[0.04] p-5">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-[16px] border border-white/10 bg-white/8 text-white">
                                        <ShieldCheck className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Operasyon notu</p>
                                        <p className="mt-1 text-sm font-semibold text-white">Temiz teslim, hizli aramadan daha degerlidir.</p>
                                    </div>
                                </div>
                                <p className="mt-4 text-sm leading-7 text-zinc-400">
                                    Kullaniciya sadece veri vermeyin. Okunur, anlasilir ve tekrar kullanilabilir bir liste verin. Zakrom en iyi bu sekilde deger uretir.
                                </p>
                            </div>
                        </motion.div>
                    </div>
                </section>

                <section className="relative border-t border-white/5 bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.12),transparent_20%),black] px-5 py-12 sm:px-6 md:py-18">
                    <div className="mx-auto max-w-6xl">
                        <div className="mb-8 flex flex-col gap-3 md:mb-10">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Playbook fikirleri</p>
                            <h2 className="max-w-3xl text-3xl font-semibold tracking-[-0.04em] text-white md:text-5xl">
                                Ekip tipine gore ayni sistemi farkli kullan.
                            </h2>
                        </div>

                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                            {PLAYBOOKS.map((item, index) => (
                                <motion.article
                                    key={item.title}
                                    initial={isLite ? false : { opacity: 0, y: 24 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={VP}
                                    transition={{ duration: 0.45, delay: isLite ? 0 : index * 0.08 }}
                                    className="rounded-[28px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.03))] p-6"
                                >
                                    <div className="flex h-11 w-11 items-center justify-center rounded-[16px] border border-white/10 bg-white/8 text-white">
                                        <Sparkles className="h-5 w-5" />
                                    </div>
                                    <h3 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-white">{item.title}</h3>
                                    <p className="mt-3 text-sm leading-7 text-zinc-400">{item.description}</p>
                                </motion.article>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="relative flex items-center justify-center overflow-hidden border-t border-white/5 bg-black px-5 py-14 sm:px-6 md:py-24">
                    <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.08),transparent_42%)] opacity-80 mix-blend-overlay" />
                    <div className="relative z-10 flex max-w-3xl flex-col items-center gap-6 text-center">
                        <h2 className="text-4xl font-bold tracking-[-0.05em] text-white md:text-6xl">Ilk rehberi simdi uygula.</h2>
                        <p className="max-w-2xl text-base leading-7 text-zinc-400 md:text-lg">
                            Ucretsiz basla, ilk taramani kur ve teslim formatini ekibine uygun hale getir. Geri kalan her sey daha kolay akar.
                        </p>
                        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                            <Link
                                href={guideSignupHref}
                                className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-8 py-4 text-sm font-bold text-black transition-transform hover:scale-[1.02]"
                            >
                                Ucretsiz Dene
                                <ArrowRight className="h-4 w-4" />
                            </Link>
                            <Link
                                href="/pricing"
                                className="inline-flex items-center justify-center rounded-full border border-white/16 bg-white/[0.04] px-8 py-4 text-sm font-bold text-white transition-colors hover:bg-white/[0.08]"
                            >
                                Fiyatlandirmayi Incele
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            <MarketingFooter />
        </div>
    );
}
