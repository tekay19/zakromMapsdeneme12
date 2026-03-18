"use client";

import { memo, useCallback, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, LogOut, Hexagon } from "lucide-react";
import { signOut } from "next-auth/react";
import { AnimatePresence, motion } from "framer-motion";

import { DASHBOARD_NAVIGATION, isDashboardRouteActive } from "@/components/dashboard/dashboard-nav";
import { cn } from "@/lib/utils";

type SidebarProps = {
    collapsed: boolean;
    onToggleCollapsed: () => void;
};

export const Sidebar = memo(function Sidebar({ collapsed, onToggleCollapsed }: SidebarProps) {
    const pathname = usePathname();
    const router = useRouter();

    const handleSignOut = useCallback(() => {
        void signOut({ callbackUrl: "/auth/signin", redirect: true }).then(() => {
            window.location.replace("/auth/signin");
        });
    }, []);

    const prefetchRoute = useCallback((href: string) => {
        void router.prefetch(href);
    }, [router]);

    useEffect(() => {
        for (const item of DASHBOARD_NAVIGATION) {
            void router.prefetch(item.href);
        }
    }, [router]);

    return (
        <div className="relative flex h-full flex-col p-4">
            <div className={cn("mb-8 flex items-center gap-3 px-2 py-4 transition-all duration-300", collapsed && "justify-center")}>
                <div className="flex h-11 w-11 items-center justify-center rounded-btn bg-primary text-primary-foreground shadow-sm">
                    <Hexagon className="h-5 w-5" />
                </div>

                <AnimatePresence mode="wait">
                    {!collapsed ? (
                        <motion.div
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -8 }}
                            className="min-w-0"
                        >
                            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                                Lead Discovery Engine
                            </p>
                            <h1 className="text-xl font-semibold tracking-[-0.02em] text-foreground">Zakrom</h1>
                        </motion.div>
                    ) : null}
                </AnimatePresence>
            </div>

            <nav className="flex-1 space-y-2">
                {DASHBOARD_NAVIGATION.map((item) => {
                    const isActive = isDashboardRouteActive(pathname, item.href);

                    return (
                        <Link
                            key={item.name}
                            href={item.href}
                            title={collapsed ? item.name : undefined}
                            onMouseEnter={() => prefetchRoute(item.href)}
                            onFocus={() => prefetchRoute(item.href)}
                            className={cn(
                                "relative flex items-center gap-3 overflow-hidden rounded-btn border px-4 py-3 text-sm font-medium transition-all",
                                collapsed ? "justify-center px-0" : "",
                                isActive
                                    ? "border-primary/20 bg-primary/8 text-foreground shadow-sm"
                                    : "border-transparent text-foreground/72 hover:border-border hover:bg-muted hover:text-foreground"
                            )}
                        >
                            <item.icon className={cn("h-5 w-5 shrink-0", isActive ? "text-primary" : "text-muted-foreground")} />

                            {!collapsed ? (
                                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="whitespace-nowrap">
                                    {item.name}
                                </motion.span>
                            ) : null}
                        </Link>
                    );
                })}
            </nav>

            <div className="mt-auto border-t border-border pt-6">
                <div className="space-y-2">
                    <button
                        onClick={handleSignOut}
                        title={collapsed ? "Cikis yap" : undefined}
                        className={cn(
                            "flex w-full items-center gap-3 rounded-btn border border-transparent px-4 py-3 text-sm font-medium text-rose-400 transition-all hover:border-rose-500/30 hover:bg-rose-500/10",
                            collapsed ? "justify-center px-0" : ""
                        )}
                    >
                        <LogOut className="h-5 w-5" />
                        {!collapsed ? <span>Cikis yap</span> : null}
                    </button>
                </div>
            </div>

            <button
                onClick={onToggleCollapsed}
                className="absolute -right-3 top-24 flex h-8 w-8 items-center justify-center rounded-btn border border-border bg-background text-foreground shadow-sm transition-transform hover:scale-105"
            >
                {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
        </div>
    );
});

Sidebar.displayName = "Sidebar";
