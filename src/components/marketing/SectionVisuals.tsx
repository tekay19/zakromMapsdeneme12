"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

/* ─────────────────────────────────────────────
   FLOATING ORB — large ambient glow that drifts
───────────────────────────────────────────── */
export function FloatingOrb({
    color = "bg-indigo-500/20",
    size = "w-[500px] h-[500px]",
    position = "top-1/4 left-1/4",
    blur = "blur-[120px]",
    delay = 0,
    className,
}: {
    color?: string;
    size?: string;
    position?: string;
    blur?: string;
    delay?: number;
    className?: string;
}) {
    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1.6, delay, ease: "easeOut" }}
            className={cn(
                "pointer-events-none absolute rounded-full animate-orb-drift",
                color,
                size,
                position,
                blur,
                className
            )}
            style={{ animationDelay: `${delay}s` }}
        />
    );
}

/* ─────────────────────────────────────────────
   DOT GRID — subtle background pattern
───────────────────────────────────────────── */
export function DotGrid({
    spacing = 40,
    opacity = 0.03,
    color = "white",
}: {
    spacing?: number;
    opacity?: number;
    color?: string;
}) {
    return (
        <div
            className="pointer-events-none absolute inset-0"
            style={{
                opacity,
                backgroundImage: `radial-gradient(circle at 1px 1px, ${color} 1px, transparent 0)`,
                backgroundSize: `${spacing}px ${spacing}px`,
            }}
        />
    );
}

/* ─────────────────────────────────────────────
   GRADIENT MESH — soft radial gradient background
───────────────────────────────────────────── */
export function GradientMesh({
    variant = "light",
}: {
    variant?: "light" | "dark" | "indigo" | "emerald";
}) {
    const gradients: Record<string, string> = {
        light: "bg-[radial-gradient(circle_at_top_left,rgba(125,211,252,0.24),transparent_22%),radial-gradient(circle_at_82%_10%,rgba(196,181,253,0.24),transparent_24%),linear-gradient(180deg,#f7f9ff_0%,#fbfdff_56%,#f5f7ff_100%)]",
        dark: "bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.15),transparent_50%),radial-gradient(ellipse_at_bottom_right,rgba(139,92,246,0.1),transparent_50%)]",
        indigo: "bg-[radial-gradient(circle_at_30%_20%,rgba(99,102,241,0.12),transparent_40%),radial-gradient(circle_at_70%_80%,rgba(79,70,229,0.08),transparent_40%)]",
        emerald: "bg-[radial-gradient(circle_at_30%_20%,rgba(16,185,129,0.12),transparent_40%),radial-gradient(circle_at_70%_80%,rgba(52,211,153,0.08),transparent_40%)]",
    };

    return (
        <div
            className={cn("pointer-events-none fixed inset-0 -z-10", gradients[variant])}
        />
    );
}

/* ─────────────────────────────────────────────
   FLOATING PARTICLES — small animated dots
───────────────────────────────────────────── */
export function FloatingParticles({
    count = 6,
    color = "bg-indigo-400",
}: {
    count?: number;
    color?: string;
}) {
    return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {Array.from({ length: count }).map((_, i) => (
                <div
                    key={i}
                    className={cn(
                        "absolute rounded-full animate-float-particle",
                        color,
                        i % 2 === 0 ? "h-1.5 w-1.5 opacity-40" : "h-1 w-1 opacity-25"
                    )}
                    style={{
                        left: `${15 + (i * 70) / count}%`,
                        top: `${20 + ((i * 37) % 60)}%`,
                        animationDelay: `${i * 1.2}s`,
                        animationDuration: `${5 + (i % 3) * 2}s`,
                    }}
                />
            ))}
        </div>
    );
}

export function SignalCurrent({
    className,
    tone = "light",
    lineCount = 3,
}: {
    className?: string;
    tone?: "light" | "dark";
    lineCount?: number;
}) {
    const railClass =
        tone === "dark"
            ? "border-white/8 bg-white/[0.03]"
            : "border-slate-200/75 bg-white/55";
    const beamClass =
        tone === "dark"
            ? "from-transparent via-cyan-300/45 to-transparent"
            : "from-transparent via-indigo-400/35 to-transparent";
    const sparkClass =
        tone === "dark"
            ? "bg-cyan-300 shadow-[0_0_22px_rgba(103,232,249,0.7)]"
            : "bg-indigo-500 shadow-[0_0_18px_rgba(99,102,241,0.52)]";

    return (
        <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
            {Array.from({ length: lineCount }).map((_, index) => {
                const top = 18 + index * (54 / Math.max(1, lineCount - 1));

                return (
                    <div
                        key={index}
                        className={cn(
                            "absolute left-[-6%] right-[-6%] h-px rounded-full border-y",
                            railClass
                        )}
                        style={{ top: `${top}%` }}
                    >
                        <div className={cn("absolute inset-0 bg-gradient-to-r animate-signal-flow", beamClass)} />
                        <motion.span
                            className={cn(
                                "absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full",
                                sparkClass
                            )}
                            animate={{ x: ["-10%", "108%"] }}
                            transition={{
                                duration: 4.8 + index * 0.8,
                                repeat: Number.POSITIVE_INFINITY,
                                ease: "linear",
                                delay: index * 0.9,
                            }}
                        />
                    </div>
                );
            })}
        </div>
    );
}

/* ─────────────────────────────────────────────
   SCAN LINE — horizontal moving line effect
───────────────────────────────────────────── */
export function ScanLine({
    color = "bg-indigo-500/30",
}: {
    color?: string;
}) {
    return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-inherit">
            <div
                className={cn(
                    "absolute left-0 right-0 h-px animate-scan-line",
                    color
                )}
            />
        </div>
    );
}

/* ─────────────────────────────────────────────
   GLOWING BORDER — animated border glow effect
───────────────────────────────────────────── */
export function GlowingBorder({
    children,
    className,
    glowColor = "rgba(79,70,229,0.15)",
}: {
    children: React.ReactNode;
    className?: string;
    glowColor?: string;
}) {
    return (
        <motion.div
            className={cn("relative", className)}
            whileHover={{
                boxShadow: `0 0 30px ${glowColor}, 0 20px 60px -20px ${glowColor}`,
            }}
            transition={{ duration: 0.3 }}
        >
            {children}
        </motion.div>
    );
}

/* ─────────────────────────────────────────────
   PAGE BACKGROUND — reusable page wrapper with ambient effects
   Used by all inner marketing pages for consistent look.
───────────────────────────────────────────── */
export function PageBackground({
    children,
    variant = "light",
}: {
    children: React.ReactNode;
    variant?: "light" | "dark";
}) {
    if (variant === "dark") {
        return (
            <div className="relative min-h-screen overflow-hidden bg-slate-950 text-white">
                <FloatingOrb color="bg-indigo-600/20" position="top-1/4 left-1/4" size="w-[600px] h-[600px]" />
                <FloatingOrb color="bg-violet-600/15" position="bottom-1/4 right-1/4" size="w-[500px] h-[500px]" delay={1} />
                <DotGrid spacing={40} opacity={0.03} color="white" />
                <SignalCurrent tone="dark" className="fixed inset-x-0 top-[14vh] -z-10 opacity-70" />
                {children}
            </div>
        );
    }

    return (
        <div className="relative min-h-screen overflow-x-hidden bg-[#f7f9ff] text-foreground selection:bg-primary/20">
            <GradientMesh variant="light" />
            <div className="public-prism fixed -top-28 left-[-100px] -z-10 h-[420px] w-[420px] bg-cyan-200/45" />
            <div className="public-prism fixed right-[-70px] top-4 -z-10 h-[340px] w-[340px] bg-violet-200/40 [animation-delay:-5s]" />
            <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[42vh] bg-[linear-gradient(180deg,rgba(255,255,255,0.72),transparent)]" />
            <SignalCurrent tone="light" className="fixed inset-x-0 top-[13vh] -z-10 opacity-75" />
            <div className="public-beam fixed inset-x-0 top-0 -z-10 h-[48vh]" />
            {children}
        </div>
    );
}
