"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMotionBudget } from "@/hooks/useMotionBudget";

export function LegalPageLayout({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    const { budget, isLite } = useMotionBudget();
    return (
        <main data-motion={budget} className="min-h-screen bg-background text-foreground py-20 px-4 relative overflow-hidden">
            <div className={cn(
                "absolute -top-20 -left-16 w-72 h-72 rounded-full bg-primary/15 blur-[120px] pointer-events-none",
                !isLite && "public-orb-float"
            )} />
            <div className={cn(
                "absolute -bottom-24 -right-20 w-80 h-80 rounded-full bg-accent/15 blur-[120px] pointer-events-none",
                !isLite && "public-orb-float [animation-delay:-2.2s]"
            )} />
            <div className="max-w-4xl mx-auto">
                <Link
                    href="/"
                    className="inline-flex items-center gap-2 text-sm text-foreground/70 hover:text-foreground transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" />
                    Ana Sayfaya Dön
                </Link>

                <header className="mt-6 mb-10">
                    <h1 className="type-h1">{title}</h1>
                    <p className="type-body text-foreground/65 mt-3">
                        Bu metin bilgilendirme amaçlıdır. Resmi hukuk danışmanlığının yerine geçmez.
                    </p>
                </header>

                <article className="space-y-8 rounded-2xl border border-border/40 dark:border-border/10 bg-white dark:bg-white/5 p-6 md:p-8 public-reveal">
                    {children}
                </article>
            </div>
        </main>
    );
}
