"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

const NAV_LINKS = [
    { href: "/#features", label: "Özellikler", matchPath: null },
    { href: "/#product-preview", label: "Panel", matchPath: null },
    { href: "/pricing", label: "Fiyatlandırma", matchPath: "/pricing" },
    { href: "/sss", label: "S.S.S.", matchPath: "/sss" },
];

export default function SiteHeader() {
    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const pathname = usePathname();

    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 20);
        };
        window.addEventListener("scroll", handleScroll);
        return () => window.removeEventListener("scroll", handleScroll);
    }, []);

    // Close mobile menu on route change
    useEffect(() => {
        setMobileMenuOpen(false);
    }, [pathname]);

    return (
        <header
            className={cn(
                "fixed top-0 inset-x-0 z-50 transition-all duration-500",
                scrolled
                    ? "bg-background/80 backdrop-blur-xl border-b border-border/10 shadow-[0_4px_30px_rgba(0,0,0,0.3)] py-3"
                    : "bg-transparent py-5"
            )}
        >
            <div className="container-fluid flex items-center justify-between">
                <Link href="/" className="flex items-center gap-2.5 relative z-50 group">
                    <motion.div
                        whileHover={{ scale: 1.1, rotate: -5 }}
                        whileTap={{ scale: 0.95 }}
                        className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-accent text-white flex items-center justify-center font-black text-sm shadow-[0_0_20px_rgba(59,130,246,0.4)] group-hover:shadow-[0_0_30px_rgba(59,130,246,0.6)] transition-shadow"
                    >
                        Z
                    </motion.div>
                    <span className="text-xl font-bold tracking-tight text-foreground">Zakrom</span>
                </Link>

                {/* Desktop Nav */}
                <nav className="hidden md:flex items-center gap-1">
                    {NAV_LINKS.map((link) => {
                        const isActive = link.matchPath && pathname === link.matchPath;
                        return (
                            <Link
                                key={link.href}
                                href={link.href}
                                className={cn(
                                    "relative px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200",
                                    isActive
                                        ? "text-foreground"
                                        : "text-foreground/60 hover:text-foreground hover:bg-white/5"
                                )}
                            >
                                {link.label}
                                {isActive && (
                                    <motion.div
                                        layoutId="nav-indicator"
                                        className="absolute inset-0 rounded-lg bg-white/10 border border-border/20"
                                        transition={{ type: "spring", stiffness: 350, damping: 30 }}
                                    />
                                )}
                            </Link>
                        );
                    })}
                </nav>

                <div className="hidden md:flex items-center gap-3">
                    <Link href="/auth/signin" className="text-sm font-semibold text-foreground/80 hover:text-foreground transition-colors px-3 py-2 rounded-lg hover:bg-white/5">
                        Giriş Yap
                    </Link>
                    <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
                        <Link
                            href="/auth/signin"
                            className="h-10 px-5 rounded-xl bg-gradient-to-r from-primary to-accent text-white font-semibold inline-flex items-center gap-2 hover:shadow-[0_0_25px_-5px_var(--color-primary)] transition-all"
                        >
                            Hemen Başla <ArrowRight className="w-4 h-4" />
                        </Link>
                    </motion.div>
                </div>

                {/* Mobile Menu Toggle */}
                <div className="md:hidden flex items-center gap-2 z-50">
                    <motion.button
                        whileTap={{ scale: 0.9 }}
                        className="relative p-2 text-foreground/70 hover:text-foreground rounded-lg hover:bg-white/5"
                        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                        aria-label="Toggle menu"
                    >
                        {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                    </motion.button>
                </div>

                {/* Mobile Nav */}
                <AnimatePresence>
                    {mobileMenuOpen && (
                        <motion.div
                            initial={{ opacity: 0, y: -10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            transition={{ duration: 0.2 }}
                            className="fixed inset-0 z-40 bg-background/95 backdrop-blur-2xl pt-24 px-6 md:hidden flex flex-col items-center"
                        >
                            <nav className="flex flex-col items-center gap-4 text-lg w-full max-w-xs">
                                {NAV_LINKS.map((link, index) => (
                                    <motion.div
                                        key={link.href}
                                        initial={{ opacity: 0, y: 20 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: index * 0.05 }}
                                        className="w-full"
                                    >
                                        <Link
                                            href={link.href}
                                            onClick={() => setMobileMenuOpen(false)}
                                            className={cn(
                                                "block w-full text-center py-3 rounded-xl font-medium transition-colors",
                                                link.matchPath && pathname === link.matchPath
                                                    ? "bg-white/10 text-foreground border border-border/20"
                                                    : "text-foreground/70 hover:text-foreground hover:bg-white/5"
                                            )}
                                        >
                                            {link.label}
                                        </Link>
                                    </motion.div>
                                ))}
                            </nav>
                            <div className="flex flex-col gap-3 mt-8 w-full max-w-xs">
                                <Link
                                    href="/auth/signin"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="h-12 w-full rounded-xl border border-border/20 flex items-center justify-center font-semibold text-foreground hover:bg-white/5 transition-colors"
                                >
                                    Giriş Yap
                                </Link>
                                <Link
                                    href="/auth/signin"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="h-12 w-full rounded-xl bg-gradient-to-r from-primary to-accent text-white flex items-center justify-center font-bold gap-2"
                                >
                                    Hemen Başla <ArrowRight className="w-4 h-4" />
                                </Link>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </header>
    );
}
