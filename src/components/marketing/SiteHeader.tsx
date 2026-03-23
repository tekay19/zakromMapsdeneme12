"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronDown, Menu, X } from "lucide-react";

import {
    LANDING_PRODUCT_ITEMS,
    RESOURCE_MENU_ITEMS,
    USE_CASE_ITEMS,
} from "@/lib/marketing/landing-content";
import { toPublicAppUrl } from "@/lib/public-app-url";
import { cn } from "@/lib/utils";

type MenuKey = "product" | "solutions" | "resources" | null;
type MobileSectionKey = Exclude<MenuKey, null>;
type DesktopDropdownItem = {
    id: string;
    href?: string;
    title?: string;
    label?: string;
    description?: string;
};

const MOBILE_MENU_SECTIONS = [
    {
        key: "product" as const,
        label: "Ürün",
        items: LANDING_PRODUCT_ITEMS.map((item) => ({
            id: item.id,
            label: item.title,
            description: item.description,
            href: item.href,
        })),
    },
    {
        key: "solutions" as const,
        label: "Çözümler",
        items: USE_CASE_ITEMS.map((item) => ({
            id: item.id,
            label: item.title,
            description: item.description,
            href: item.href,
        })),
    },
    {
        key: "resources" as const,
        label: "Kaynaklar",
        items: RESOURCE_MENU_ITEMS.map((item) => ({
            id: item.id,
            label: item.label,
            description: item.description,
            href: item.href,
        })),
    },
];

const signInHref = toPublicAppUrl("/auth/signin");
const signUpHref = toPublicAppUrl("/auth/signup");

function DesktopDropdown({
    activeMenu,
    keyName,
    items,
    onMouseEnter,
}: {
    activeMenu: MenuKey;
    keyName: Exclude<MenuKey, null>;
    items: DesktopDropdownItem[];
    onMouseEnter: (key: Exclude<MenuKey, null>) => void;
}) {
    return (
        <AnimatePresence>
            {activeMenu === keyName && (
                <motion.div
                    initial={{ opacity: 0, y: 10, rotateX: -10 }}
                    animate={{ opacity: 1, y: 0, rotateX: 0 }}
                    exit={{ opacity: 0, y: 5, rotateX: -5 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    onMouseEnter={() => onMouseEnter(keyName)}
                    className="absolute left-1/2 top-[calc(100%+12px)] w-[480px] -translate-x-1/2 rounded-2xl border border-white/10 bg-zinc-950/90 p-3 shadow-2xl backdrop-blur-2xl"
                    style={{ perspective: 1000 }}
                >
                    <div className="grid grid-cols-2 gap-2">
                        {items.map((item) => (
                            <Link
                                key={item.id}
                                href={item.href || "#"}
                                className="group flex flex-col justify-center rounded-xl p-4 transition-colors hover:bg-white/5"
                            >
                                <div className="flex items-center justify-between text-sm font-semibold text-white">
                                    {item.title || item.label}
                                    <ArrowRight className="h-4 w-4 -translate-x-2 text-white/0 transition-all group-hover:translate-x-0 group-hover:text-white/100" />
                                </div>
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                                    {item.description}
                                </p>
                            </Link>
                        ))}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

export default function SiteHeader() {
    const pathname = usePathname();
    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [mobileExpanded, setMobileExpanded] = useState<MobileSectionKey | null>("product");
    const [activeMenu, setActiveMenu] = useState<MenuKey>(null);
    const hoverIntervalRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        const handleScroll = () => {
            setScrolled(window.scrollY > 20);
        };

        handleScroll();
        window.addEventListener("scroll", handleScroll);
        return () => window.removeEventListener("scroll", handleScroll);
    }, []);

    useEffect(() => {
        setMobileMenuOpen(false);
        setActiveMenu(null);
        setMobileExpanded("product");
    }, [pathname]);

    useEffect(() => {
        return () => {
            if (hoverIntervalRef.current) {
                clearTimeout(hoverIntervalRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (!mobileMenuOpen) {
            document.body.style.overflow = "";
            return;
        }

        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setMobileMenuOpen(false);
            }
        };

        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", handleEscape);

        return () => {
            document.body.style.overflow = "";
            window.removeEventListener("keydown", handleEscape);
        };
    }, [mobileMenuOpen]);

    const handleMenuHover = useCallback((key: MenuKey) => {
        if (hoverIntervalRef.current) {
            clearTimeout(hoverIntervalRef.current);
        }
        hoverIntervalRef.current = setTimeout(() => setActiveMenu(key), 100);
    }, []);

    const handleMenuLeave = useCallback(() => {
        if (hoverIntervalRef.current) {
            clearTimeout(hoverIntervalRef.current);
        }
        hoverIntervalRef.current = setTimeout(() => setActiveMenu(null), 150);
    }, []);

    const toggleMobileSection = useCallback((key: MobileSectionKey) => {
        setMobileExpanded((current) => (current === key ? null : key));
    }, []);

    return (
        <header
            className={cn(
                "fixed inset-x-0 top-0 z-50 transition-all duration-500",
                scrolled ? "py-2" : "py-3 md:py-6"
            )}
        >
            <div
                className={cn(
                    "mx-auto flex h-14 w-[calc(100%-1rem)] max-w-7xl items-center justify-between rounded-[24px] px-4 transition-all duration-500 sm:h-16 sm:w-[calc(100%-1.5rem)] sm:px-6",
                    scrolled
                        ? "border border-white/10 bg-black/60 shadow-[0_8px_32px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
                        : "border border-transparent bg-transparent"
                )}
            >
                <Link
                    href="/"
                    aria-label="Ana sayfa"
                    onClick={() => {
                        setActiveMenu(null);
                        setMobileMenuOpen(false);
                    }}
                    className="flex items-center gap-3"
                >
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-base font-bold text-zinc-950">
                        Z
                    </div>
                    <span className="text-base font-bold tracking-tight text-white sm:text-lg">
                        Zakrom
                    </span>
                </Link>

                <nav className="hidden items-center gap-1 lg:flex" onMouseLeave={handleMenuLeave}>
                    <div className="relative">
                        <button
                            onMouseEnter={() => handleMenuHover("product")}
                            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:text-white"
                        >
                            Ürünler <ChevronDown className="h-4 w-4 opacity-50" />
                        </button>
                        <DesktopDropdown
                            activeMenu={activeMenu}
                            keyName="product"
                            items={LANDING_PRODUCT_ITEMS}
                            onMouseEnter={handleMenuHover}
                        />
                    </div>
                    <div className="relative">
                        <button
                            onMouseEnter={() => handleMenuHover("solutions")}
                            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:text-white"
                        >
                            Çözümler <ChevronDown className="h-4 w-4 opacity-50" />
                        </button>
                        <DesktopDropdown
                            activeMenu={activeMenu}
                            keyName="solutions"
                            items={USE_CASE_ITEMS}
                            onMouseEnter={handleMenuHover}
                        />
                    </div>
                    <div className="relative">
                        <button
                            onMouseEnter={() => handleMenuHover("resources")}
                            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:text-white"
                        >
                            Kaynaklar <ChevronDown className="h-4 w-4 opacity-50" />
                        </button>
                        <DesktopDropdown
                            activeMenu={activeMenu}
                            keyName="resources"
                            items={RESOURCE_MENU_ITEMS}
                            onMouseEnter={handleMenuHover}
                        />
                    </div>
                    <Link
                        href="/pricing"
                        onMouseEnter={() => handleMenuHover(null)}
                        className="px-4 py-2 text-sm font-medium text-zinc-300 transition-colors hover:text-white"
                    >
                        Fiyatlandırma
                    </Link>
                </nav>

                <div className="flex items-center gap-2 sm:gap-4">
                    <Link
                        href={signInHref}
                        className="hidden text-sm font-medium text-zinc-300 transition-colors hover:text-white lg:block"
                    >
                        Giriş Yap
                    </Link>
                    <Link
                        href={signUpHref}
                        className="hidden items-center justify-center rounded-full bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-[0_14px_32px_rgba(79,70,229,0.3)] transition-all hover:scale-105 hover:bg-indigo-700 lg:inline-flex"
                    >
                        Ücretsiz Dene
                    </Link>
                    <button
                        onClick={() => setMobileMenuOpen(true)}
                        aria-label="Menüyü aç"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.1] hover:text-white lg:hidden"
                    >
                        <Menu className="h-5 w-5" />
                    </button>
                </div>
            </div>

            <AnimatePresence>
                {mobileMenuOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setMobileMenuOpen(false)}
                        className="fixed inset-0 z-50 bg-black/70 p-3 backdrop-blur-xl sm:p-4 lg:hidden"
                    >
                        <motion.div
                            initial={{ x: 32, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: 24, opacity: 0 }}
                            transition={{ duration: 0.28, ease: "easeOut" }}
                            onClick={(event) => event.stopPropagation()}
                            className="ml-auto flex h-full w-full max-w-sm flex-col overflow-hidden rounded-[28px] border border-white/10 bg-zinc-950 shadow-[0_24px_80px_rgba(0,0,0,0.45)]"
                        >
                            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                                <div>
                                    <p className="text-lg font-bold tracking-tight text-white">Zakrom</p>
                                    <p className="mt-1 text-xs uppercase tracking-[0.22em] text-zinc-500">
                                        Mobil menü
                                    </p>
                                </div>
                                <button
                                    onClick={() => setMobileMenuOpen(false)}
                                    aria-label="Menüyü kapat"
                                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-zinc-300 transition hover:border-white/20 hover:text-white"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>

                            <div className="flex-1 overflow-y-auto px-4 py-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <Link
                                        onClick={() => setMobileMenuOpen(false)}
                                        href="/pricing"
                                        className="rounded-[20px] border border-white/10 bg-white/[0.04] px-4 py-4 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
                                    >
                                        Fiyatlandırma
                                    </Link>
                                    <Link
                                        onClick={() => setMobileMenuOpen(false)}
                                        href="/sss"
                                        className="rounded-[20px] border border-white/10 bg-white/[0.04] px-4 py-4 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
                                    >
                                        SSS
                                    </Link>
                                </div>

                                <div className="mt-4 space-y-3">
                                    {MOBILE_MENU_SECTIONS.map((section) => {
                                        const isOpen = mobileExpanded === section.key;
                                        return (
                                            <div
                                                key={section.key}
                                                className="overflow-hidden rounded-[22px] border border-white/10 bg-white/[0.04]"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => toggleMobileSection(section.key)}
                                                    className="flex w-full items-center justify-between px-4 py-4 text-left"
                                                >
                                                    <div>
                                                        <p className="text-sm font-semibold text-white">{section.label}</p>
                                                        <p className="mt-1 text-xs leading-5 text-zinc-500">
                                                            Telefonda hızlı gezinme için düzenlendi.
                                                        </p>
                                                    </div>
                                                    <ChevronDown
                                                        className={cn(
                                                            "h-5 w-5 text-zinc-500 transition-transform duration-300",
                                                            isOpen && "rotate-180 text-white"
                                                        )}
                                                    />
                                                </button>

                                                <AnimatePresence initial={false}>
                                                    {isOpen && (
                                                        <motion.div
                                                            initial={{ height: 0, opacity: 0 }}
                                                            animate={{ height: "auto", opacity: 1 }}
                                                            exit={{ height: 0, opacity: 0 }}
                                                            transition={{ duration: 0.22, ease: "easeOut" }}
                                                            className="overflow-hidden"
                                                        >
                                                            <div className="space-y-2 border-t border-white/8 px-2 pb-2 pt-2">
                                                                {section.items.map((item) => (
                                                                    <Link
                                                                        key={item.id}
                                                                        onClick={() => setMobileMenuOpen(false)}
                                                                        href={item.href}
                                                                        className="block rounded-[18px] border border-transparent px-3 py-3 transition hover:border-white/10 hover:bg-white/[0.05]"
                                                                    >
                                                                        <span className="block text-sm font-medium text-white">
                                                                            {item.label}
                                                                        </span>
                                                                        <span className="mt-1 block text-xs leading-5 text-zinc-400">
                                                                            {item.description}
                                                                        </span>
                                                                    </Link>
                                                                ))}
                                                            </div>
                                                        </motion.div>
                                                    )}
                                                </AnimatePresence>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="border-t border-white/10 px-4 py-4">
                                <div className="grid grid-cols-2 gap-3">
                                    <Link
                                        onClick={() => setMobileMenuOpen(false)}
                                        href={signInHref}
                                        className="inline-flex items-center justify-center rounded-full border border-white/12 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
                                    >
                                        Giriş Yap
                                    </Link>
                                    <Link
                                        onClick={() => setMobileMenuOpen(false)}
                                        href={signUpHref}
                                        className="inline-flex items-center justify-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-[0_14px_32px_rgba(79,70,229,0.28)] transition hover:bg-indigo-700"
                                    >
                                        Ücretsiz Dene
                                        <ArrowRight className="h-4 w-4" />
                                    </Link>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    );
}
