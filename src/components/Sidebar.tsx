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
            <div className={cn("mb-8 flex items-center gap-3 px-3 py-6 transition-all duration-300", collapsed && "justify-center")}>
                <motion.div
                    whileHover={{ scale: 1.05, rotate: 5 }}
                    className="bg-gradient-to-br from-primary via-indigo-500 to-accent p-2.5 rounded-2xl shadow-xl shadow-primary/20 cursor-pointer"
                >
                    <Hexagon className="w-6 h-6 text-white fill-white/20" />
                </motion.div>

                <AnimatePresence mode="wait">
                    {!collapsed ? (
                        <motion.div
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            className="min-w-0 flex items-center gap-2"
                        >
                            <h1 className="text-2xl font-black bg-gradient-to-r from-white via-white/90 to-white/60 bg-clip-text text-transparent tracking-tighter">
                                Zakrom
                            </h1>
                            <span className="text-[9px] uppercase tracking-widest text-white/90 font-black bg-white/10 border border-white/10 px-2 py-0.5 rounded-full backdrop-blur-md">
                                Pro
                            </span>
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
                                "relative flex items-center gap-3 overflow-hidden rounded-btn border px-4 py-3 text-sm font-medium transition-all text-left",
                                collapsed ? "justify-center px-0 border-transparent" : "border-transparent",
                                isActive
                                    ? "text-white border-primary/20"
                                    : "text-white/50 hover:text-white hover:border-white/10"
                            )}
                        >
                            {isActive && (
                                <motion.div
                                    layoutId="sidebar-active"
                                    className="absolute inset-0 bg-gradient-to-r from-primary/80 to-accent/80 backdrop-blur-xl -z-10 shadow-lg shadow-primary/30"
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                />
                            )}
                            {!isActive && (
                                <div className="absolute inset-0 bg-white/5 opacity-0 hover:opacity-100 transition-opacity -z-10" />
                            )}
                            <item.icon className={cn("h-5 w-5 shrink-0 transition-transform duration-300", isActive ? "text-white scale-110" : "text-white/50")} />

                            {!collapsed ? (
                                <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="whitespace-nowrap">
                                    {item.name}
                                </motion.span>
                            ) : null}
                        </Link>
                    );
                })}
            </nav>

            <div className="mt-auto border-t border-white/10 pt-6">
                <button
                    onClick={handleSignOut}
                    title={collapsed ? "Sign Out" : undefined}
                    className={cn(
                        "flex w-full items-center gap-3 rounded-2xl px-4 py-4 text-sm font-black text-red-400/80 hover:text-red-400 hover:bg-red-500/10 transition-all group",
                        collapsed ? "justify-center px-0" : ""
                    )}
                >
                    <LogOut className="h-5 w-5 group-hover:scale-110 transition-transform" />
                    {!collapsed ? <span>Sign Out</span> : null}
                </button>
            </div>

            <button
                onClick={onToggleCollapsed}
                className="absolute -right-3 top-24 w-6 h-6 rounded-full bg-primary border border-white/20 flex items-center justify-center text-white shadow-xl hover:scale-110 transition-transform z-50"
            >
                {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
        </div>
    );
});

Sidebar.displayName = "Sidebar";


