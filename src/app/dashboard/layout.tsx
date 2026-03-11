
"use client";

import { DashboardDataProvider } from "@/components/dashboard/DashboardDataProvider";
import { Sidebar } from "@/components/Sidebar";
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const [collapsed, setCollapsed] = useState(false);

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

    return (
        <div className="flex h-screen bg-background text-foreground overflow-hidden font-sans selection:bg-primary/30 selection:text-primary-foreground">
            {/* Ambient Background Glows */}
            <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(circle_at_20%_20%,rgba(99,102,241,0.05)_0,transparent_50%)]" />
            <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(circle_at_80%_80%,rgba(168,85,247,0.05)_0,transparent_50%)]" />

            {/* Sidebar Container */}
            <motion.aside
                initial={false}
                animate={{ width: collapsed ? 100 : 256 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="hidden md:block h-full border-r border-border/40 dark:border-border/10 bg-card/85 dark:bg-black/40 backdrop-blur-3xl z-40 shadow-[0_24px_60px_rgba(15,23,42,0.08)] dark:shadow-none z-40"
            >
                <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
            </motion.aside>

            {/* Main Content Area */}
            <main className="flex-1 h-full overflow-hidden relative flex flex-col">
                <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-8 scroll-smooth scrollbar-hide">
                    {/* Page Header Accent Glow */}
                    <div className="absolute top-0 left-1/4 w-1/2 h-64 bg-primary/10 rounded-full blur-[120px] -z-10 pointer-events-none transform -translate-y-1/2" />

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
            </main>
        </div>
    );
}
