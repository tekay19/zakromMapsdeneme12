"use client";

import Link from "next/link";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AuthShell } from "@/components/auth/AuthShell";

const PASSWORD_RULES = [
    { label: "En az 10 karakter", test: (v: string) => v.length >= 10 },
    { label: "Buyuk harf (A-Z)", test: (v: string) => /[A-Z]/.test(v) },
    { label: "Kucuk harf (a-z)", test: (v: string) => /[a-z]/.test(v) },
    { label: "Rakam (0-9)", test: (v: string) => /[0-9]/.test(v) },
    { label: "Ozel karakter (!@#$%^&*-_)", test: (v: string) => /[!@#$%^&*\-_]/.test(v) },
];

export default function SignUpPage() {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showPasswordHints, setShowPasswordHints] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        setSuccess(null);
        setLoading(true);

        try {
            const response = await fetch("/api/auth/signup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, email, password }),
            });

            const contentType = response.headers.get("Content-Type");
            let data: any = null;

            if (contentType && contentType.includes("application/json")) {
                try {
                    data = await response.json();
                } catch (parseError) {
                    console.error("JSON parse error:", parseError);
                }
            } else {
                const text = await response.text();
                console.warn("Non-JSON response:", text);
                data = { message: "Sunucu yanit vermedi. Lutfen tekrar deneyin." };
            }

            if (!response.ok) {
                setError(data?.message ?? "Kayit basarisiz. Bir hata olustu.");
                return;
            }

            setSuccess(data?.message ?? "Kayit basarili. Lutfen e-postanizi kontrol edin.");
            setName("");
            setEmail("");
            setPassword("");
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell
            eyebrow="New account"
            title="Takımını kur ve ilk workflow'unu başlat."
            description="Hesabını aç, canlı veri toplama ve lead enrichment akışını dakikalar içinde kullanmaya başla."
            backHref="/"
            backLabel="Ana sayfa"
            highlights={["Ücretsiz başlangıç", "Hızlı onboarding", "Aksiyon odaklı pipeline"]}
        >
            <div className="relative z-10 flex w-full flex-col gap-6 rounded-[30px] p-6 sm:p-8 md:p-10">
                <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">Yeni hesap</p>
                    <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">Takımını kur ve başla</h1>
                    <p className="form-helper">Google Maps verisini daha hızlı hedef listeye ve CRM akışına dönüştür.</p>
                </div>

                {success ? <div className="status-notice border-white/20 bg-white/5 text-white">{success}</div> : null}

                <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                    <div className="flex flex-col gap-2">
                        <label className="form-label">İsim</label>
                        <input
                            type="text"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            autoComplete="name"
                            required
                            placeholder="Adın soyadın"
                            className="input-field h-12"
                        />
                    </div>

                    <div className="flex flex-col gap-2">
                        <label className="form-label">E-posta</label>
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            autoComplete="email"
                            required
                            placeholder="ornek@firma.com"
                            className="input-field h-12"
                        />
                    </div>

                    <div className="flex flex-col gap-2">
                        <label className="form-label">Şifre</label>
                        <div className="relative">
                            <input
                                type={showPassword ? "text" : "password"}
                                value={password}
                                onChange={(event) => {
                                    setPassword(event.target.value);
                                    if (!showPasswordHints && event.target.value.length > 0) {
                                        setShowPasswordHints(true);
                                    }
                                }}
                                autoComplete="new-password"
                                required
                                placeholder="Güçlü bir şifre belirle"
                                className="input-field h-12 pr-11"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 transition-colors hover:text-white"
                                tabIndex={-1}
                                aria-label={showPassword ? "Sifreyi gizle" : "Sifreyi goster"}
                            >
                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                        {showPasswordHints ? (
                            <ul className="mt-1 space-y-1">
                                {PASSWORD_RULES.map((rule) => {
                                    const passed = rule.test(password);
                                    return (
                                        <li key={rule.label} className={`flex items-center gap-1.5 text-xs transition-colors ${passed ? "text-emerald-400" : "text-zinc-500"}`}>
                                            <span className={`inline-block h-1 w-1 rounded-full ${passed ? "bg-emerald-400" : "bg-zinc-600"}`} />
                                            {rule.label}
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            <p className="form-helper">En az 10 karakter, büyük-küçük harf, rakam ve sembol kullan.</p>
                        )}
                    </div>

                    {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}

                    <button type="submit" disabled={loading} className="btn-primary h-12 w-full">
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Kaydol
                    </button>
                </form>

                <div className="flex items-center justify-center gap-2 text-sm">
                    <span className="text-zinc-400">Zaten hesabın var mı?</span>
                    <Link href="/auth/signin" className="font-semibold text-primary transition-colors hover:text-primary/80">
                        Giriş yap
                    </Link>
                </div>

                <p className="mx-auto max-w-[320px] text-center text-xs leading-6 text-zinc-400">
                    Hesap oluşturarak kullanım koşulları ve gizlilik politikasını kabul etmiş olursun.
                </p>
            </div>
        </AuthShell>
    );
}
