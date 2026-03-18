"use client";

import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";

import { formatUserRoleLabel } from "@/lib/admin/access";

type Props = {
    children: React.ReactNode;
    userRole: string;
    userEmail: string | null;
    userName: string | null;
};

export function AdminLayoutClient({ children, userRole, userEmail, userName }: Props) {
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
            const saved = localStorage.getItem("admin_sidebar_collapsed");
            if (saved === "1") setCollapsed(true);
        } catch {
            // ignore
        }
    }, []);

    const toggleCollapsed = useCallback(() => {
        setCollapsed((c) => {
            const next = !c;
            try {
                localStorage.setItem("admin_sidebar_collapsed", next ? "1" : "0");
            } catch {
                // ignore
            }
            return next;
        });
    }, []);

    return (
        <div className="dark flex h-screen overflow-hidden bg-[#020617] text-foreground font-sans selection:bg-red-500/30 selection:text-foreground [color-scheme:dark]">
            {/* Ambient Background */}
            <div className="fixed inset-0 pointer-events-none -z-10 opacity-20 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-red-500/20 via-orange-500/5 to-transparent blur-[100px]" />
            <div className="fixed inset-0 pointer-events-none -z-10 opacity-20 bg-[radial-gradient(ellipse_at_bottom_right,_var(--tw-gradient-stops))] from-orange-500/20 via-red-500/5 to-transparent blur-[100px]" />

            {/* Sidebar */}
            <motion.aside
                initial={false}
                animate={{ width: collapsed ? 96 : 300 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="hidden md:block h-full border-r border-zinc-800/80 bg-zinc-950 z-40 shadow-none"
            >
                <AdminSidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
            </motion.aside>

            {/* Main Content */}
            <main className="flex-1 h-full overflow-hidden relative flex flex-col">
                {/* Top Bar */}
                <div className="flex items-center justify-between px-8 py-4 border-b border-zinc-800/80 bg-zinc-950/60 backdrop-blur-2xl sticky top-0 z-30">
                    <div className="flex items-center gap-3">
                        <div className="h-2 w-2 rounded-full bg-green-500 animate-[pulse_2s_ease-in-out_infinite] shadow-[0_0_12px_rgba(34,197,94,0.6)]" />
                        <span className="text-sm font-semibold text-foreground/70">
                            Super Admin Paneli
                        </span>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="px-3 py-1 rounded-full font-bold text-[11px] uppercase tracking-widest bg-gradient-to-r from-red-500/10 to-orange-500/10 border border-red-500/20 text-red-400 shadow-sm">
                            {formatUserRoleLabel(userRole)}
                        </div>
                        <div className="h-6 w-px bg-zinc-800" />
                        <span className="text-sm font-medium text-foreground/80">
                            {userName || userEmail}
                        </span>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-8 md:px-12 md:py-10 scroll-smooth scrollbar-hide relative">
                    <div className="absolute top-0 left-1/4 w-1/2 h-64 bg-gradient-to-b from-red-500/10 to-transparent rounded-full blur-[120px] -z-10 pointer-events-none transform -translate-y-1/2" />

                    <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.1 }}
                        className="max-w-[1920px] mx-auto w-full"
                    >
                        {children}
                    </motion.div>
                </div>
            </main>
        </div>
    );
}
