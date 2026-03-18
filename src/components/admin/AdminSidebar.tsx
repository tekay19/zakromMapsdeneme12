"use client";

import { memo, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
    ChevronLeft,
    ChevronRight,
    LayoutDashboard,
    Users,
    CreditCard,
    Database,
    Server,
    ScrollText,
    Shield,
    LogOut,
    Coins,
    Webhook,
    RotateCcw,
    Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { adminMutationFetch } from "@/lib/admin/client-fetch";

const navigation = [
    { name: "Genel Bakış", href: "/admin", icon: LayoutDashboard },
    { name: "Kullanıcılar", href: "/admin/users", icon: Users },
    { name: "Finans", href: "/admin/billing", icon: CreditCard },
    { name: "Refunds", href: "/admin/refunds", icon: RotateCcw },
    { name: "Kredi Hareketleri", href: "/admin/credits", icon: Coins },
    { name: "Stripe Webhooks", href: "/admin/webhooks", icon: Webhook },
    { name: "Cache", href: "/admin/cache", icon: Database },
    { name: "Altyapı", href: "/admin/infrastructure", icon: Server },
    { name: "Audit Log", href: "/admin/audit-log", icon: ScrollText },
];

type AdminSidebarProps = {
    collapsed: boolean;
    onToggleCollapsed: () => void;
};

export const AdminSidebar = memo(function AdminSidebar({
    collapsed,
    onToggleCollapsed,
}: AdminSidebarProps) {
    const pathname = usePathname();
    const router = useRouter();
    const [loggingOut, setLoggingOut] = useState(false);

    const prefetchRoute = useCallback(
        (href: string) => {
            void router.prefetch(href);
        },
        [router]
    );

    useEffect(() => {
        for (const item of navigation) {
            void router.prefetch(item.href);
        }
    }, [router]);

    const handleSecureLogout = useCallback(async () => {
        if (loggingOut) return;
        setLoggingOut(true);
        try {
            const res = await adminMutationFetch("/api/admin/logout", { method: "POST" });
            const data = await res.json().catch(() => null);
            window.location.href = data?.redirectUrl || "/auth/signin";
        } catch {
            window.location.href = "/auth/signin";
        }
    }, [loggingOut]);

    return (
        <div className="flex flex-col h-full p-4 relative">
            {/* Header */}
            <div
                className={cn(
                    "flex items-center gap-4 px-3 py-6 mb-6 transition-all duration-300",
                    collapsed ? "justify-center" : ""
                )}
            >
                <motion.div
                    whileHover={{ scale: 1.05, rotate: 5 }}
                    whileTap={{ scale: 0.95 }}
                    className="bg-gradient-to-br from-red-500 via-orange-500 to-amber-500 p-3 rounded-2xl shadow-lg shadow-red-500/30 cursor-pointer relative group"
                >
                    <div className="absolute inset-0 rounded-2xl bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                    <Shield className="w-6 h-6 text-white relative z-10" />
                </motion.div>

                <AnimatePresence mode="wait">
                    {!collapsed && (
                        <motion.div
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -10 }}
                            className="min-w-0 flex flex-col justify-center"
                        >
                            <h1 className="text-2xl font-black bg-gradient-to-r from-red-500 to-orange-500 bg-clip-text text-transparent tracking-tighter leading-none">
                                Zakrom
                            </h1>
                            <span className="text-[10px] font-bold text-zinc-400 mt-1 uppercase tracking-widest pl-0.5">
                                Super Admin Paneli
                            </span>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Navigation */}
            <nav className="flex-1 space-y-1.5">
                {navigation.map((item) => {
                    const isActive =
                        pathname === item.href ||
                        (item.href !== "/admin" && pathname.startsWith(item.href));
                    return (
                        <Link
                            key={item.name}
                            href={item.href}
                            title={collapsed ? item.name : undefined}
                            onMouseEnter={() => prefetchRoute(item.href)}
                            onFocus={() => prefetchRoute(item.href)}
                            className={cn(
                                "flex items-center gap-3 px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all relative group overflow-hidden",
                                collapsed ? "justify-center px-0" : "",
                                isActive
                                    ? "text-white font-bold"
                                    : "text-zinc-400 hover:text-white"
                            )}
                        >
                            <AnimatePresence>
                                {isActive && (
                                    <motion.div
                                        layoutId="admin-sidebar-active"
                                        className="absolute inset-0 bg-red-500/10 border border-red-500/20 -z-10 shadow-sm"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                                    />
                                )}
                            </AnimatePresence>

                            {!isActive && (
                                <div className="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity -z-10" />
                            )}

                            <item.icon
                                className={cn(
                                    "w-5 h-5 transition-transform duration-300 group-hover:scale-110",
                                    isActive
                                        ? "text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.5)]"
                                        : "text-zinc-500 group-hover:text-zinc-300"
                                )}
                            />

                            {!collapsed && (
                                <motion.span
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="whitespace-nowrap"
                                >
                                    {item.name}
                                </motion.span>
                            )}
                        </Link>
                    );
                })}
            </nav>

            {/* Secure Logout */}
            <div className="mt-auto pt-4 border-t border-zinc-800/50">
                <button
                    type="button"
                    onClick={handleSecureLogout}
                    disabled={loggingOut}
                    title={collapsed ? "Guvenli Cikis" : undefined}
                    className={cn(
                        "flex items-center gap-3 w-full px-4 py-3.5 rounded-2xl text-sm font-semibold transition-all group",
                        collapsed ? "justify-center px-0" : "",
                        "text-zinc-400 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                    )}
                >
                    {loggingOut ? (
                        <Loader2 className="w-5 h-5 animate-spin text-red-400" />
                    ) : (
                        <LogOut className="w-5 h-5 text-zinc-500 group-hover:text-red-400 transition-colors" />
                    )}
                    {!collapsed && (
                        <span className="whitespace-nowrap">
                            {loggingOut ? "Cikis yapiliyor..." : "Guvenli Cikis"}
                        </span>
                    )}
                </button>
            </div>

            {/* Toggle */}
            <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={onToggleCollapsed}
                className="absolute -right-4 top-10 w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-400 shadow-lg hover:shadow-xl transition-all z-50 hover:text-white"
            >
                {collapsed ? (
                    <ChevronRight className="w-4 h-4 ml-0.5" />
                ) : (
                    <ChevronLeft className="w-4 h-4 mr-0.5" />
                )}
            </motion.button>
        </div>
    );
});

AdminSidebar.displayName = "AdminSidebar";
