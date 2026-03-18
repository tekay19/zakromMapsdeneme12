"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";

import { AuthShell } from "@/components/auth/AuthShell";

function RestrictedContent() {
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");

  const message = useMemo(() => {
    if (reason === "banned") {
      return "Bu hesabin erisimi guvenlik veya uyumluluk nedeniyle kisitlandi. Detay icin destek ekibine ulasin.";
    }

    return "Bu alana erisim izniniz su anda bulunmuyor.";
  }, [reason]);

  return (
    <div className="relative z-10 flex w-full flex-col gap-6 rounded-[30px] p-6 sm:p-8 md:p-10">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">Restricted access</p>
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">Erisim kisitlandi</h1>
        <p className="form-helper">{message}</p>
      </div>

      <div className="status-notice border-amber-500/30 bg-amber-500/10 text-amber-100">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Giris durumunuz degisse bile bu sayfa destek ekipleriyle ilerlemek icin bilgilendirme amacli tutulur.</span>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/auth/signin" className="btn-primary h-12 flex-1">
          Giris sayfasina don
        </Link>
        <Link href="/" className="btn-secondary h-12 flex-1">
          Ana sayfaya git
        </Link>
      </div>
    </div>
  );
}

export default function RestrictedPage() {
  return (
    <AuthShell
      eyebrow="Account protection"
      title="Guvenlik kontrolleri bu oturum icin erisimi durdurdu."
      description="Sistem kritik user ve admin yuzeylerinde ayni restricted-state davranisini uygular."
      backHref="/"
      backLabel="Ana sayfa"
      highlights={["Net hata nedeni", "User ve admin panel uyumu", "Guvenli geri donus akisi"]}
    >
      <RestrictedContent />
    </AuthShell>
  );
}
