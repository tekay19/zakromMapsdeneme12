"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";

function VerifyEmailForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [token] = useState(() => searchParams.get("token") ?? "");
    const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
    const [message, setMessage] = useState("");

    // Remove token from URL immediately to prevent leakage via Referer/history
    useEffect(() => {
        if (token) {
            window.history.replaceState({}, "", "/auth/verify-email");
        }
    }, [token]);

    const handleConfirm = useCallback(async () => {
        if (!token || status === "loading") return;
        setStatus("loading");

        try {
            const response = await fetch("/api/account/email/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token }),
            });

            const data = await response.json();
            if (response.ok && data.ok) {
                setStatus("success");
                setMessage(data.message || "Email adresiniz guncellendi.");
                setTimeout(() => router.push("/auth/signin?emailChanged=1"), 2000);
            } else {
                setStatus("error");
                setMessage(data.message || "Dogrulama basarisiz.");
            }
        } catch {
            setStatus("error");
            setMessage("Bir hata olustu. Lutfen tekrar deneyin.");
        }
    }, [token, status, router]);

    if (!token) {
        return (
            <div className="relative z-10 w-full space-y-6 rounded-[30px] p-6 sm:p-8 md:p-10">
                <div className="space-y-2 text-center">
                    <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">
                        Gecersiz Baglanti
                    </h1>
                    <p className="form-helper">
                        Email dogrulama tokeni bulunamadi. Lutfen email adresinize gelen baglantiya tiklayin.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="relative z-10 w-full space-y-6 rounded-[30px] p-6 sm:p-8 md:p-10">
            <div className="space-y-2 text-center">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">
                    Email dogrulama
                </p>
                <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">
                    Email adresini onayla
                </h1>
                <p className="form-helper">
                    Email adresinizi degistirmek istediginizi onaylayin.
                </p>
            </div>

            {status === "success" ? (
                <div className="status-notice border-emerald-200/20 bg-emerald-500/10 text-emerald-400">
                    {message} Giris sayfasina yonlendiriliyorsunuz...
                </div>
            ) : status === "error" ? (
                <div className="status-notice border-rose-200/20 bg-rose-500/10 text-rose-400">
                    {message}
                </div>
            ) : null}

            {status !== "success" && (
                <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={status === "loading"}
                    className="btn-primary h-12 w-full"
                >
                    {status === "loading" ? "Dogrulaniyor..." : "Email degisikligini onayla"}
                </button>
            )}
        </div>
    );
}

export default function VerifyEmailPage() {
    return (
        <AuthShell
            eyebrow="Email dogrulama"
            title="Email adresini guvenle degistir."
            description="Yeni email adresini onayla ve hesabini guncelle."
            backHref="/auth/signin"
            backLabel="Girise don"
            highlights={["Guvenli token akisi", "Tek tikla onay", "Aninda guncelleme"]}
        >
            <Suspense fallback={<div className="relative z-10 p-8 text-sm font-medium text-zinc-400">Yukleniyor...</div>}>
                <VerifyEmailForm />
            </Suspense>
        </AuthShell>
    );
}
