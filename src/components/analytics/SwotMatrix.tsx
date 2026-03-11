"use client";

import type { StrategyReport, SwotImpact } from "@/lib/analysis/strategy-engine";
import { cn } from "@/lib/utils";

function impactClass(impact: SwotImpact) {
  if (impact === "HIGH") return "text-rose-100 bg-rose-500/20 border-rose-400/30";
  if (impact === "MEDIUM") return "text-amber-100 bg-amber-500/20 border-amber-400/30";
  return "text-emerald-100 bg-emerald-500/20 border-emerald-400/30";
}

function quadrantColor(key: "strengths" | "weaknesses" | "opportunities" | "threats") {
  if (key === "strengths") return "border-emerald-400/25 bg-emerald-500/10";
  if (key === "weaknesses") return "border-rose-400/25 bg-rose-500/10";
  if (key === "opportunities") return "border-cyan-400/25 bg-cyan-500/10";
  return "border-amber-400/25 bg-amber-500/10";
}

function quadrantTitle(key: "strengths" | "weaknesses" | "opportunities" | "threats") {
  if (key === "strengths") return "Strengths";
  if (key === "weaknesses") return "Weaknesses";
  if (key === "opportunities") return "Opportunities";
  return "Threats";
}

export function SwotMatrix({ strategy }: { strategy: StrategyReport }) {
  const quadrants: Array<"strengths" | "weaknesses" | "opportunities" | "threats"> = [
    "strengths",
    "weaknesses",
    "opportunities",
    "threats",
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {quadrants.map((key) => (
        <section
          key={key}
          className={cn("rounded-2xl border p-4 space-y-3", quadrantColor(key))}
        >
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-black uppercase tracking-wide text-foreground">{quadrantTitle(key)}</h4>
            <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-white dark:bg-white/5 dark:bg-black/30 border border-border/40 dark:border-border/10 text-foreground/90">
              Skor: {strategy.quadrantScores[key]}
            </span>
          </div>

          <div className="space-y-3">
            {strategy.swotDetailed[key].map((item) => (
              <article key={item.id} className="rounded-xl border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 dark:bg-black/20 p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-bold text-foreground leading-tight">{item.title}</p>
                  <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-white dark:bg-white/10 border border-border/50 dark:border-border/15 text-foreground/85">
                    {item.score}
                  </span>
                </div>
                <p className="text-xs text-foreground/65 mt-2">{item.evidence}</p>
                <p className="text-xs text-foreground/80 mt-2">
                  <span className="text-foreground/70 dark:text-foreground/50">Aksiyon:</span> {item.action}
                </p>
                <span
                  className={cn(
                    "inline-flex mt-2 text-[10px] font-black uppercase tracking-wide px-2 py-1 rounded-md border",
                    impactClass(item.impact)
                  )}
                >
                  {item.impact}
                </span>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
