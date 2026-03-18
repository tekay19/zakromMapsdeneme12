"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { AuthShell } from "@/components/auth/AuthShell";

function ResetPasswordForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    // Capture token once, then clear it from URL to prevent leakage via Referer/history
    const [token] = useState(() => searchParams.get("token"));

    useEffect(() => {
        if (token) {
            window.history.replaceState({}, "", "/auth/reset");
        }
    }, [token]);

    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        setStatus(null);

        if (!token) {
            setError("Sifirlama tokeni bulunamadi.");
            return;
        }

        if (password !== confirm) {
            setError("Sifreler eslesmiyor.");
            return;
        }

        setLoading(true);
        try {
            const response = await fetch("/api/auth/reset", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, password }),
            });

            const data = await response.json();
            if (!response.ok) {
                setError(data?.message ?? "Islem basarisiz.");
                return;
            }

            setStatus("Sifreniz guncellendi. Giris sayfasina yonlendiriliyorsunuz.");
            setPassword("");
            setConfirm("");
            setTimeout(() => router.push("/auth/signin"), 1200);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="relative z-10 w-full space-y-6 rounded-[30px] p-6 sm:p-8 md:p-10">
            <div className="space-y-2 text-center">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">Yeni şifre</p>
                <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">Yeni şifre belirle</h1>
                <p className="form-helper">Güçlü bir şifre belirleyin ve hesabınızı koruyun.</p>
            </div>

            {!token ? (
                <div className="status-notice border-amber-200 bg-amber-50 text-amber-700">
                    Sıfırlama tokeni bulunamadı. Lütfen{" "}
                    <Link href="/auth/forgot" className="font-semibold underline">
                        yeni bir sıfırlama isteği
                    </Link>{" "}
                    oluşturun.
                </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-5">
                <div className="space-y-2">
                    <label className="form-label">Yeni şifre</label>
                    <input
                        type="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete="new-password"
                        required
                        className="input-field h-12"
                        placeholder="En az 10 karakter"
                    />
                </div>

                <div className="space-y-2">
                    <label className="form-label">Yeni şifre (tekrar)</label>
                    <input
                        type="password"
                        value={confirm}
                        onChange={(event) => setConfirm(event.target.value)}
                        autoComplete="new-password"
                        required
                        className="input-field h-12"
                        placeholder="Tekrar yazın"
                    />
                </div>

                {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}
                {status ? <div className="status-notice border-white/20 bg-white/5 text-white">{status}</div> : null}

                <button type="submit" disabled={loading || !token} className="btn-primary h-12 w-full">
                    {loading ? "Güncelleniyor..." : "Şifreyi güncelle"}
                </button>
            </form>
        </div>
    );
}

export default function ResetPasswordPage() {
    return (
        <AuthShell
            eyebrow="Reset password"
            title="Yeni şifreyle güvenli şekilde geri dön."
            description="Sıfırlama bağlantısını doğrula, yeni şifreni belirle ve ekibini kaldığı akışa tekrar bağla."
            backHref="/auth/signin"
            backLabel="Girişe dön"
            highlights={["Güvenli token akışı", "Hızlı şifre yenileme", "Tekrar erişim"]}
        >
            <Suspense fallback={<div className="relative z-10 p-8 text-sm font-medium text-zinc-400">Yükleniyor...</div>}>
                <ResetPasswordForm />
            </Suspense>
        </AuthShell>
    );
}
