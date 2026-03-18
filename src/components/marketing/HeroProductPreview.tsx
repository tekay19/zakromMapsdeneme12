"use client";

import Image from "next/image";
import { motion } from "framer-motion";

import { Tilt3D } from "@/components/marketing/Tilt3D";
import { cn } from "@/lib/utils";

type HeroJourneyStep = {
    id: string;
    title: string;
    eta: string;
};

type HeroProductPreviewProps = {
    heroJourneyIndex: number;
    heroJourneyProgress: number;
    isLite: boolean;
    prefersReducedMotion: boolean | null;
    steps: HeroJourneyStep[];
};

const FLOATING_BADGES = [
    { label: "Canli tarama", tone: "bg-cyan-400/14 text-cyan-100 border-cyan-300/20" },
    { label: "E-posta bulundu", tone: "bg-emerald-400/14 text-emerald-100 border-emerald-300/20" },
    { label: "Aksiyon hazir", tone: "bg-violet-400/14 text-violet-100 border-violet-300/20" },
];

const SIDE_PANELS = [
    {
        id: "lead-grid",
        title: "Lead paneli",
        description: "Canli veri ve enrichment gorunumu",
        image: "/marketing/lead-grid.svg",
        className: "lg:translate-y-10",
    },
    {
        id: "analytics",
        title: "Sinyal katmani",
        description: "Trend, kalite ve otomasyon katmani",
        image: "/nano-hero-2.png",
        className: "lg:translate-y-4",
    },
];

export default function HeroProductPreview({
    isLite,
    prefersReducedMotion,
}: HeroProductPreviewProps) {
    return (
        <div className="relative public-reveal">
            <div className="pointer-events-none absolute right-0 top-0 h-56 w-56 rounded-full bg-cyan-300/28 blur-[100px]" />
            <div className="pointer-events-none absolute bottom-0 left-12 h-48 w-48 rounded-full bg-violet-300/24 blur-[100px]" />

            <div className="absolute left-6 top-6 z-20 hidden flex-wrap gap-2 md:flex">
                {FLOATING_BADGES.map((badge, index) => (
                    <motion.div
                        key={badge.label}
                        initial={false}
                        animate={
                            prefersReducedMotion || isLite
                                ? { y: 0, opacity: 1 }
                                : { y: [0, -4, 0], opacity: [0.92, 1, 0.92] }
                        }
                        transition={{ duration: 3.2, repeat: isLite ? 0 : Infinity, delay: index * 0.3 }}
                        className={cn(
                            "rounded-full border px-3 py-1.5 text-xs font-semibold shadow-[0_20px_40px_-24px_rgba(15,23,42,0.65)] backdrop-blur",
                            badge.tone
                        )}
                    >
                        {badge.label}
                    </motion.div>
                ))}
            </div>

            <Tilt3D
                className="rounded-[36px] border border-slate-200/80 bg-white/88 p-3 shadow-[0_40px_120px_-56px_rgba(15,23,42,0.25)] backdrop-blur-xl md:p-4"
                disabled={isLite}
            >
                <div className="overflow-hidden rounded-[30px] border border-slate-200/80 bg-[#07111f]">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-slate-300/80">
                        <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                            <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                        </div>
                        <div className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-100">
                            Gorsel akis
                        </div>
                    </div>

                    <div className="grid gap-4 p-4 md:p-5 xl:grid-cols-2">
                        {SIDE_PANELS.map((panel, index) => (
                            <motion.article
                                key={panel.id}
                                initial={isLite ? false : { opacity: 0, y: 18 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.45, delay: isLite ? 0 : index * 0.08 }}
                                className={cn(
                                    "overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.05] p-3",
                                    panel.className
                                )}
                            >
                                <div className="relative overflow-hidden rounded-[22px] border border-white/10 bg-slate-950/60">
                                    <div className="absolute left-4 top-4 z-10 rounded-full border border-white/10 bg-slate-950/55 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white">
                                        {panel.title}
                                    </div>
                                    <div className="absolute bottom-4 left-4 z-10 rounded-[18px] border border-white/10 bg-slate-950/62 px-4 py-3 backdrop-blur">
                                        <p className="text-sm font-semibold text-white">{panel.description}</p>
                                    </div>
                                    <Image
                                        src={panel.image}
                                        alt={panel.description}
                                        width={1600}
                                        height={1100}
                                        className="h-[250px] w-full object-cover object-center"
                                    />
                                </div>
                            </motion.article>
                        ))}
                    </div>
                </div>
            </Tilt3D>
        </div>
    );
}
