"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { DashboardDataProvider } from "@/components/dashboard/DashboardDataProvider";
import { Sidebar } from "@/components/Sidebar";
import { startTransition, useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LogOut } from "lucide-react";
import { DASHBOARD_NAVIGATION, isDashboardRouteActive } from "@/components/dashboard/dashboard-nav";
import { useRemoteVersionSync } from "@/hooks/use-remote-version-sync";
import {
    dispatchDashboardPanelSyncEvent,
    redirectForDashboardSyncError,
} from "@/lib/panel-sync";
import { cn } from "@/lib/utils";

export default function DashboardLayoutClient({
    children,
}: {
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const router = useRouter();
    const [collapsed, setCollapsed] = useState(false);

    useEffect(() => {
        const root = document.documentElement;
        const body = document.body;
        const rootWasDark = root.classList.contains("dark");
        const bodyWasDark = body.classList.contains("dark");
        const prevRootColorScheme = root.style.colorScheme;
        const prevBodyColorScheme = body.style.colorScheme;

        if (!rootWasDark) root.classList.add("dark");
        if (!bodyWasDark) body.classList.add("dark");
        root.style.colorScheme = "dark";
        body.style.colorScheme = "dark";

        return () => {
            if (!rootWasDark) root.classList.remove("dark");
            if (!bodyWasDark) body.classList.remove("dark");
            root.style.colorScheme = prevRootColorScheme;
            body.style.colorScheme = prevBodyColorScheme;
        };
    }, []);

    useEffect(() => {
        try {
            const saved = localStorage.getItem("dashboard_sidebar_collapsed");
            if (saved === "1") setCollapsed(true);
        } catch {
            // ignore
        }
    }, []);

    const toggleCollapsed = useCallback(() => {
        setCollapsed((c) => {
            const next = !c;
            try {
                localStorage.setItem("dashboard_sidebar_collapsed", next ? "1" : "0");
            } catch {
                // ignore
            }
            return next;
        });
    }, []);

    const handleSignOut = useCallback(() => {
        void signOut({ callbackUrl: "/auth/signin", redirect: true }).then(() => {
            window.location.replace("/auth/signin");
        });
    }, []);

    // Prevent back-button from showing cached dashboard after sign-out
    const { status } = useSession();
    useEffect(() => {
        if (status === "unauthenticated") {
            window.location.replace("/auth/signin");
        }
    }, [status]);

    useRemoteVersionSync({
        endpoint: "/api/dashboard/panel-sync",
        onVersionChange: () => {
            dispatchDashboardPanelSyncEvent();
            startTransition(() => {
                router.refresh();
            });
        },
        onErrorStatus: ({ status, code }) => {
            redirectForDashboardSyncError(status, code);
        },
    });

    return (
        <div className="dark flex h-screen overflow-hidden bg-[#020617] text-slate-50 font-sans selection:bg-primary/30 selection:text-primary-foreground [color-scheme:dark]">
            <div className="fixed inset-0 pointer-events-none -z-0 bg-mesh opacity-10" />
            <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(circle_at_20%_20%,rgba(99,102,241,0.05)_0,transparent_50%)]" />
            <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(circle_at_80%_80%,rgba(16,185,129,0.05)_0,transparent_50%)]" />

            <motion.aside
                initial={false}
                animate={{ width: collapsed ? 100 : 256 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="z-40 hidden h-full border-r border-border/80 bg-slate-950/92 shadow-sm backdrop-blur-sm md:block"
            >
                <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
            </motion.aside>

            <main className="flex-1 h-full overflow-hidden relative flex flex-col">
                <div className="sticky top-0 z-30 border-b border-border/10 bg-slate-950/85 px-4 py-3 backdrop-blur md:hidden">
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <div className="text-[11px] font-black uppercase tracking-[0.22em] text-foreground/45">
                                Dashboard
                            </div>
                            <div className="text-lg font-bold text-foreground">Zakrom</div>
                        </div>
                        <button
                            type="button"
                            onClick={handleSignOut}
                            className="inline-flex items-center gap-2 rounded-xl border border-border/10 bg-white/5 px-3 py-2 text-xs font-bold text-foreground/80"
                        >
                            <LogOut className="h-4 w-4" />
                            Cikis
                        </button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-8 scroll-smooth scrollbar-hide">
                    <div className="pointer-events-none absolute left-1/4 top-0 -z-10 h-64 w-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[120px]" />

                    <DashboardDataProvider>
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: 0.1 }}
                            className="max-w-[1920px] mx-auto w-full"
                        >
                            {children}
                        </motion.div>
                    </DashboardDataProvider>
                </div>

                <nav className="sticky bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-border/10 bg-slate-950/92 p-2 backdrop-blur md:hidden">
                    {DASHBOARD_NAVIGATION.map((item) => {
                        const active = isDashboardRouteActive(pathname, item.href);

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={cn(
                                    "flex flex-col items-center justify-center gap-1 rounded-2xl px-2 py-3 text-[11px] font-bold transition-all",
                                    active
                                        ? "bg-primary/15 text-primary"
                                        : "text-foreground/55 hover:bg-white/5 hover:text-foreground"
                                )}
                            >
                                <item.icon className="h-4 w-4" />
                                <span className="text-center leading-tight">{item.name}</span>
                            </Link>
                        );
                    })}
                </nav>
            </main>
        </div>
    );
}
