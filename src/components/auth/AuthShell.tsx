import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";

type AuthShellProps = {
    eyebrow: string;
    title: string;
    description: string;
    backHref: string;
    backLabel: string;
    highlights: string[];
    children: ReactNode;
};

export function AuthShell({
    eyebrow,
    title,
    description,
    backHref,
    backLabel,
    highlights,
    children,
}: AuthShellProps) {
    return (
        <div className="auth-shell dark flex min-h-screen bg-black text-white selection:bg-white selection:text-black">

            {/* Left Side - Visual / Marketing */}
            <div className="relative hidden w-1/2 overflow-hidden border-r border-white/10 bg-black lg:flex lg:px-12 lg:py-12 xl:px-16">
                {/* Back Link */}
                <div className="absolute left-12 top-12 z-30 xl:left-16">
                    <Link
                        href={backHref}
                        className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 py-2 pl-3 pr-4 text-sm font-medium text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        {backLabel}
                    </Link>
                </div>

                {/* Abstract Background Elements */}
                <div className="pointer-events-none absolute inset-0 z-0">
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-white/[0.04] rounded-full blur-[100px] mix-blend-screen animate-pulse-ring" />
                    <div className="absolute bottom-[-100px] left-[-100px] w-[500px] h-[500px] bg-white/[0.02] rounded-full blur-[120px] mix-blend-screen" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.08),transparent_40%)] opacity-80 mix-blend-overlay" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent" />
                </div>

                {/* Content */}
                <div className="relative z-20 flex w-full items-center py-24">
                    <div className="max-w-xl">
                        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-zinc-300">
                            {eyebrow}
                        </div>
                        <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-white md:text-5xl">
                            {title}
                        </h1>
                        <p className="mt-6 max-w-lg text-lg leading-relaxed text-zinc-400">
                            {description}
                        </p>

                        <div className="mt-12 space-y-4">
                            {highlights.map((item) => (
                                <div key={item} className="flex items-center gap-3 text-zinc-300">
                                    <CheckCircle2 className="h-5 w-5 shrink-0 text-white" />
                                    <span className="font-medium">{item}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Right Side - Form Container */}
            <div className="relative flex w-full items-center justify-center overflow-hidden px-4 py-8 sm:px-6 sm:py-10 lg:w-1/2 lg:px-10 lg:py-12 xl:px-20">
                {/* Mobile ambient background */}
                <div className="pointer-events-none absolute inset-0 z-0 lg:hidden">
                    <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-white/[0.03] rounded-full blur-[100px] mix-blend-screen" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.06),transparent_45%)] opacity-80 mix-blend-overlay" />
                </div>

                <div className="relative z-10 mx-auto w-full max-w-[460px]">
                    {/* Mobile Header */}
                    <div className="mb-5 flex items-center justify-between gap-3 lg:hidden">
                        <Link
                            href={backHref}
                            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white"
                        >
                            <ArrowLeft className="h-4 w-4" />
                            {backLabel}
                        </Link>
                        <Link href="/" className="pointer-events-auto flex items-center justify-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-base font-black text-black">
                                Z
                            </div>
                        </Link>
                    </div>

                    {/* Form Outlet */}
                    <div className="w-full rounded-[28px] border border-white/10 bg-black/40 shadow-2xl backdrop-blur-xl">
                        <div className="mb-6 hidden items-center justify-center pt-8 lg:flex">
                            <Link href="/" className="pointer-events-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-xl font-black text-black shadow-lg shadow-white/10 transition-transform hover:scale-105">
                                Z
                            </Link>
                        </div>
                        {children}
                    </div>
                </div>
            </div>

        </div>
    );
}
