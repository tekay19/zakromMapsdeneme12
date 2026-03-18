"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { AuthShell } from "@/components/auth/AuthShell";

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [status, setStatus] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        setStatus(null);
        setLoading(true);

        try {
            const response = await fetch("/api/auth/forgot", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            });

            const data = await response.json();
            if (!response.ok) {
                setError(data?.message ?? "Istek basarisiz.");
                return;
            }

            setStatus("Eger kayitliysa sifre sifirlama linki gonderildi.");
            setEmail("");
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell
            eyebrow="Password reset"
            title="Şifreni yenile ve güvenli şekilde geri dön."
            description="Kayıtlı e-postanı gir, sıfırlama bağlantısını gönderelim ve hesabına güvenli şekilde yeniden eriş."
            backHref="/auth/signin"
            backLabel="Girişe dön"
            highlights={["Güvenli sıfırlama", "E-posta doğrulama", "Hızlı geri dönüş"]}
        >
            <div className="relative z-10 w-full space-y-6 rounded-[30px] p-6 sm:p-8 md:p-10">
                <div className="space-y-2 text-center">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">Şifre yenileme</p>
                    <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">Şifreni yenile</h1>
                    <p className="form-helper">E-postanı gir, şifre sıfırlama bağlantısını gönderelim.</p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="space-y-2">
                        <label className="form-label">E-posta</label>
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            autoComplete="email"
                            required
                            className="input-field h-12"
                            placeholder="ornek@firma.com"
                        />
                    </div>

                    {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}
                    {status ? <div className="status-notice border-white/20 bg-white/5 text-white">{status}</div> : null}

                    <button type="submit" disabled={loading} className="btn-primary h-12 w-full">
                        {loading ? "Gönderiliyor..." : "Sıfırlama linki gönder"}
                    </button>
                </form>
            </div>
        </AuthShell>
    );
}
