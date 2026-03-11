import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type EnrichmentWaitBadgeProps = {
  label?: string;
  detail?: string;
  compact?: boolean;
  reducedMotion?: boolean;
  className?: string;
};

export function EnrichmentWaitBadge({
  label = "Isleniyor...",
  detail = "Iletisim verileri zenginlestiriliyor",
  compact = false,
  reducedMotion = false,
  className,
}: EnrichmentWaitBadgeProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-xl border border-cyan-300/20 bg-cyan-500/10 text-cyan-100",
        compact && reducedMotion ? "" : "backdrop-blur-md",
        compact ? "px-2.5 py-1.5" : "px-3 py-2",
        className
      )}
    >
      <span className="relative flex h-3 w-3 items-center justify-center">
        <span
          className={cn(
            "absolute inline-flex h-full w-full rounded-full bg-cyan-300/50",
            reducedMotion ? "opacity-60" : "animate-ping"
          )}
        />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-200" />
      </span>

      <span className="flex flex-col leading-tight">
        <span className="text-[10px] font-black uppercase tracking-[0.14em]">{label}</span>
        {!compact ? <span className="text-[10px] text-cyan-100/70">{detail}</span> : null}
      </span>

      <span className={cn("hidden items-end gap-0.5 sm:inline-flex", reducedMotion && "opacity-70")} aria-hidden>
        <span className={cn("h-1.5 w-1 rounded-full bg-cyan-200/50", reducedMotion ? "opacity-70" : "animate-pulse")} />
        <span className={cn("h-2.5 w-1 rounded-full bg-cyan-200/70", reducedMotion ? "opacity-80" : "animate-pulse [animation-delay:120ms]")} />
        <span className={cn("h-3.5 w-1 rounded-full bg-cyan-200/90", reducedMotion ? "opacity-90" : "animate-pulse [animation-delay:240ms]")} />
      </span>

      <Loader2 className={cn("h-3.5 w-3.5 text-cyan-100/90", reducedMotion ? "opacity-85" : "animate-spin")} />
    </div>
  );
}
