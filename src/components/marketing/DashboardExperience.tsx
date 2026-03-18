"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BadgeCheck, Database, Mail, MapPinned } from "lucide-react";

import { cn } from "@/lib/utils";

type DashboardExperienceProps = {
  isLite: boolean;
};

type ExperienceView = "heatmap" | "enrichment" | "export";

const EXPERIENCE_VIEWS: Array<{
  id: ExperienceView;
  title: string;
  description: string;
  badge: string;
}> = [
  {
    id: "heatmap",
    title: "Pazar taramasi",
    description: "Sehir, kategori ve puan filtresiyle sicak bolgeleri aninda ayikla.",
    badge: "Maps live",
  },
  {
    id: "enrichment",
    title: "Iletisim enrichment",
    description: "Website, email ve iletisim sinyallerini tek akista topla.",
    badge: "Email live",
  },
  {
    id: "export",
    title: "Teslim hazir liste",
    description: "Hazir listeyi operasyon ciktilarina cevir ve paylas.",
    badge: "Export ready",
  },
];

const LIVE_FEED_ROWS = [
  { company: "Prime Office Partners", location: "Istanbul", signal: "2 email bulundu", score: "4.7" },
  { company: "North District Realty", location: "Ankara", signal: "Website dogrulandi", score: "4.4" },
  { company: "Verde Health Club", location: "Izmir", signal: "CSV cikti hazir", score: "4.1" },
];

export default function DashboardExperience({ isLite }: DashboardExperienceProps) {
  const [activeView, setActiveView] = useState<ExperienceView>("heatmap");

  useEffect(() => {
    if (isLite) return;
    const interval = setInterval(() => {
      setActiveView((current) => {
        const currentIndex = EXPERIENCE_VIEWS.findIndex((view) => view.id === current);
        return EXPERIENCE_VIEWS[(currentIndex + 1) % EXPERIENCE_VIEWS.length].id;
      });
    }, 3200);
    return () => clearInterval(interval);
  }, [isLite]);

  const activeConfig = useMemo(
    () => EXPERIENCE_VIEWS.find((view) => view.id === activeView) ?? EXPERIENCE_VIEWS[0],
    [activeView]
  );

  return (
    <div className="grid gap-5 xl:grid-cols-[240px,1fr]">
      <div className="space-y-3">
        {EXPERIENCE_VIEWS.map((view) => {
          const selected = activeView === view.id;
          return (
            <button
              key={view.id}
              type="button"
              onClick={() => setActiveView(view.id)}
              className={cn(
                "w-full rounded-[24px] border p-4 text-left transition-all",
                selected
                  ? "border-[#f7c94b]/50 bg-[#f7c94b]/12 shadow-[0_20px_48px_-34px_rgba(247,201,75,0.65)]"
                  : "border-border/10 bg-white/[0.04] hover:border-border/25 hover:bg-white/[0.08]"
              )}
            >
              <p className="text-sm font-semibold text-foreground">{view.title}</p>
              <p className="mt-2 text-sm leading-6 text-foreground/62">{view.description}</p>
            </button>
          );
        })}

        <div className="rounded-[24px] border border-border/10 bg-white/[0.04] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-foreground/42">Hizli ozet</p>
          <p className="mt-3 text-sm leading-6 text-foreground/64">
            Uzun bir demo yerine, ekibin gorecegi ana akisi bir panelde ozetliyoruz.
          </p>
        </div>
      </div>

      <div className="rounded-[30px] border border-border/10 bg-card/90 p-4 shadow-[0_32px_120px_-56px_rgba(15,23,42,0.65)]">
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[22px] border border-border/10 bg-white/[0.04] px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-foreground/45">
              Dashboard snapshot
            </p>
            <p className="mt-1 text-base font-semibold text-foreground">{activeConfig.title}</p>
          </div>
          <div className="rounded-full border border-[#f7c94b]/30 bg-[#f7c94b]/12 px-3 py-1 text-xs font-semibold text-[#8a6512]">
            {activeConfig.badge}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.15fr,0.85fr]">
          <div className="rounded-[26px] border border-border/10 bg-[#0b1324] p-4">
            <div className="mb-4 flex items-center justify-between text-xs text-slate-300/55">
              <span>Canli liste</span>
              <span>Zakrom pipeline</span>
            </div>
            <div className="space-y-3">
              {LIVE_FEED_ROWS.map((row, index) => (
                <motion.div
                  key={row.company}
                  initial={false}
                  animate={isLite ? { opacity: 1, y: 0 } : { opacity: [0.72, 1, 0.82], y: [0, -2, 0] }}
                  transition={{ duration: 3.2, repeat: isLite ? 0 : Infinity, delay: index * 0.2 }}
                  className="grid gap-3 rounded-[18px] border border-white/8 bg-white/[0.03] p-3 md:grid-cols-[1.3fr,0.45fr,1fr]"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{row.company}</p>
                    <p className="mt-1 text-xs text-slate-300/68">{row.location}</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-sky-200">
                    <BadgeCheck className="h-4 w-4" />
                    {row.score}
                  </div>
                  <div className="text-xs text-emerald-200/90">{row.signal}</div>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-[26px] border border-border/10 bg-[#08101f] p-4">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_25%,rgba(59,130,246,0.18),transparent_22%),radial-gradient(circle_at_72%_35%,rgba(16,185,129,0.18),transparent_24%),radial-gradient(circle_at_52%_74%,rgba(247,201,75,0.18),transparent_24%)]" />
              <div className="relative z-10">
                <p className="text-xs uppercase tracking-[0.24em] text-slate-300/45">Harita ozeti</p>
                <p className="mt-2 text-sm font-semibold text-white">Sicak bolgeler ve dusuk rekabet cepleri</p>
                <div className="mt-5 h-[180px] rounded-[20px] border border-white/8 bg-[linear-gradient(180deg,#08101f_0%,#111827_100%)]">
                  <div className="grid h-full grid-cols-3 gap-3 p-4">
                    <div className="rounded-[18px] bg-sky-400/18 blur-sm" />
                    <div className="rounded-[18px] bg-emerald-400/14 blur-sm" />
                    <div className="rounded-[18px] bg-[#f7c94b]/18 blur-sm" />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              <div className="rounded-[22px] border border-border/10 bg-white/[0.04] p-4">
                <MapPinned className="h-5 w-5 text-sky-300" />
                <p className="mt-3 text-2xl font-semibold text-foreground">1,284</p>
                <p className="mt-1 text-sm text-foreground/58">Tarandi</p>
              </div>
              <div className="rounded-[22px] border border-border/10 bg-white/[0.04] p-4">
                <Mail className="h-5 w-5 text-emerald-300" />
                <p className="mt-3 text-2xl font-semibold text-foreground">382</p>
                <p className="mt-1 text-sm text-foreground/58">Email sinyali</p>
              </div>
              <div className="rounded-[22px] border border-border/10 bg-white/[0.04] p-4">
                <Database className="h-5 w-5 text-amber-300" />
                <p className="mt-3 text-2xl font-semibold text-foreground">3</p>
                <p className="mt-1 text-sm text-foreground/58">Cikti formati</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
