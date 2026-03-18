"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, FileText, ShieldCheck } from "lucide-react";

import MarketingFooter from "@/components/marketing/MarketingFooter";
import SiteHeader from "@/components/marketing/SiteHeader";

export function LegalPageLayout({
  title,
  description,
  lastUpdated,
  children,
}: {
  title: string;
  description?: string;
  lastUpdated?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-x-hidden bg-black text-white selection:bg-white/20">
      {/* Subtle ambient backdrop — matches landing page */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute top-1/4 left-1/4 h-[400px] w-[400px] rounded-full bg-white/5 blur-[120px]" />
        <div className="absolute bottom-1/3 right-1/4 h-[300px] w-[300px] rounded-full bg-indigo-500/8 blur-[100px]" />
      </div>

      <SiteHeader />

      <main className="relative z-10 pb-24 pt-28 md:pt-32">
        <div className="container-fluid">
          <motion.section
            className="rounded-2xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-sm md:p-10"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          >
            <div className="grid gap-8 lg:grid-cols-[1.08fr,0.92fr] lg:items-end">
              <div className="space-y-5">
                <Link
                  href="/"
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Ana sayfaya dön
                </Link>

                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-400">
                  <FileText className="h-4 w-4 text-indigo-400" />
                  Legal
                </div>

                <div>
                  <h1 className="type-display max-w-3xl text-white md:text-[3.75rem] md:leading-[0.98]">
                    {title}
                  </h1>
                  <p className="mt-4 max-w-2xl text-base leading-8 text-zinc-400">
                    {description ??
                      "Bu sayfa, Zakrom'un yasal ve veri işleme süreçlerine dair temel çerçeveyi açıklar."}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition-all duration-300 hover:border-indigo-500/30 hover:bg-white/[0.06]">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">Belge tipi</p>
                  <p className="mt-3 text-2xl font-semibold tracking-tight text-white">Yasal açıklama</p>
                  <p className="mt-3 text-sm leading-7 text-zinc-400">
                    Ürün, veri kullanımı ve kullanıcı hakları için referans metin.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 transition-all duration-300 hover:border-indigo-500/30 hover:bg-white/[0.06]">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-zinc-500">
                    <ShieldCheck className="h-4 w-4 text-indigo-400" />
                    Son güncelleme
                  </div>
                  <p className="mt-3 text-2xl font-semibold tracking-tight text-white">
                    {lastUpdated ?? "Mart 2026"}
                  </p>
                  <p className="mt-3 text-sm leading-7 text-zinc-400">
                    Bu içerik ürün ve mevzuat değişikliklerine göre düzenli olarak gözden geçirilir.
                  </p>
                </div>
              </div>
            </div>
          </motion.section>

          {/* Separator */}
          <div className="my-8 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />

          <motion.article
            className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm md:p-8 lg:p-10"
            initial={{ opacity: 0, y: 32 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            viewport={{ once: true, amount: 0.3 }}
          >
            <div className="mb-8 rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-5 py-4 text-sm leading-7 text-zinc-300">
              Bu metin bilgilendirme amaçlıdır ve resmi hukuk danışmanlığının yerine geçmez. Ticari veya hukuki kararlar
              için gerektiğinde profesyonel görüş alınmalıdır.
            </div>

            <div className="space-y-8 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-white [&_p]:text-zinc-400 [&_p]:leading-7 [&_a]:text-indigo-400 [&_a]:hover:text-indigo-300 [&_strong]:text-zinc-200">
              {children}
            </div>
          </motion.article>
        </div>
      </main>

      <MarketingFooter />
    </div>
  );
}
