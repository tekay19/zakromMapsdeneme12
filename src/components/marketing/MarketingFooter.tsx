"use client";

import Link from "next/link";
import { Linkedin, Twitter, Youtube } from "lucide-react";
import { LANDING_FOOTER_GROUPS } from "@/lib/marketing/landing-content";
import { FOOTER_SOCIAL_LINKS } from "@/lib/marketing/site-structure";

function SocialIcon({ icon }: { icon: "linkedin" | "twitter" | "youtube" }) {
    if (icon === "linkedin") return <Linkedin className="h-5 w-5" />;
    if (icon === "twitter") return <Twitter className="h-5 w-5" />;
    return <Youtube className="h-5 w-5" />;
}

export default function MarketingFooter() {
    return (
        <footer className="relative z-0 overflow-hidden border-t border-white/10 bg-black pb-8 pt-16 text-white md:pb-10 md:pt-20">
            {/* Extremely subtle ambient glow */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1000px] h-[300px] bg-white/[0.03] rounded-full blur-[100px] pointer-events-none" />
            
            <div className="relative z-10 mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-10 md:gap-12 xl:grid-cols-4 xl:gap-8">
                    {/* Brand Section */}
                    <div className="xl:col-span-1">
                        <Link href="/" className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-zinc-950 text-base font-bold">
                                Z
                            </div>
                            <span className="text-xl font-bold tracking-tight text-white">Zakrom</span>
                        </Link>
                        <p className="mt-6 text-sm leading-6 text-zinc-400 max-w-xs">
                            Canlı veriden satışa hazır premium lead üretmek için tek bir çatı. 
                            Satış, enrichment ve otomasyon.
                        </p>
                        <div className="mt-8 flex gap-4">
                            {FOOTER_SOCIAL_LINKS.map((social) => (
                                <Link
                                    key={social.label}
                                    href={social.href}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="p-2 rounded-full border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:border-white/20 transition-all"
                                    aria-label={social.label}
                                >
                                    {/* @ts-ignore - The types align but ts gets confused occasionally on direct prop passing */}
                                    <SocialIcon icon={social.icon as any} />
                                </Link>
                            ))}
                        </div>
                    </div>

                    {/* Links Section */}
                    <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-4 xl:col-span-3">
                        {LANDING_FOOTER_GROUPS.map((group) => (
                            <div key={group.title}>
                                <h3 className="text-sm font-semibold tracking-wider text-zinc-100 uppercase">
                                    {group.title}
                                </h3>
                                <ul className="mt-6 space-y-4">
                                    {group.links.map((link) => {
                                        const external = link.href.startsWith("mailto:");
                                        const BaseLink = external ? "a" : Link;
                                        return (
                                            <li key={link.label}>
                                                <BaseLink
                                                    href={link.href}
                                                    className="text-sm text-zinc-400 hover:text-white transition-colors"
                                                >
                                                    {link.label}
                                                </BaseLink>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/5 pt-8 sm:mt-16 sm:flex-row">
                    <p className="text-sm text-zinc-500">
                        &copy; {new Date().getFullYear()} Zakrom Inc. Tüm hakları saklıdır.
                    </p>
                    <div className="flex flex-wrap justify-center gap-4 text-sm text-zinc-500 sm:justify-end sm:gap-6">
                        <Link href="/gizlilik-politikasi" className="hover:text-white transition-colors">Gizlilik</Link>
                        <Link href="/kullanim-kosullari" className="hover:text-white transition-colors">Şartlar</Link>
                        <Link href="/cerez-politikasi" className="hover:text-white transition-colors">Çerezler</Link>
                    </div>
                </div>
            </div>
        </footer>
    );
}
