"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Tilt3D } from "@/components/marketing/Tilt3D";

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
        <div className="min-h-screen bg-background flex items-center justify-center p-6 relative overflow-hidden">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-primary/20 rounded-full blur-[120px] opacity-30 -z-10 public-orb-float" />

            <div className="w-full max-w-md space-y-8 public-reveal">
                <div className="flex flex-col items-center text-center space-y-4">
                    <div className="flex w-full items-center justify-between mb-8 px-4">
                        <Link href="/auth/signin" className="flex items-center gap-2 text-foreground/40 hover:text-foreground transition-colors group">
                            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                            Girise Don
                        </Link>
                    </div>
                    <div className="relative w-20 h-20 mb-2">
                        <Image src="/logo.png" alt="Zakrom Logo" fill className="object-contain" />
                    </div>
                    <h1 className="text-3xl font-black tracking-tighter">Sifreyi Yenile</h1>
                    <p className="text-foreground/50">E-postanizi girin, sifre sifirlama baglantisi gonderelim.</p>
                </div>

                <Tilt3D className="rounded-3xl">
                    <div className="glass-card p-8 rounded-3xl border border-border/5 space-y-4 public-3d-card">
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-xs uppercase tracking-widest text-foreground/40">E-posta</label>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    autoComplete="email"
                                    required
                                    className="w-full h-12 rounded-2xl bg-white/5 border border-border/10 px-4 text-sm text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-primary"
                                    placeholder="ornek@firma.com"
                                />
                            </div>

                            {error ? <p className="text-sm text-red-400">{error}</p> : null}
                            {status ? <p className="text-sm text-foreground/70">{status}</p> : null}

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full bg-primary text-foreground h-12 rounded-2xl font-bold hover:bg-primary/90 transition-all disabled:opacity-60"
                            >
                                {loading ? "Gonderiliyor..." : "Sifirlama Linki Gonder"}
                            </button>
                        </form>
                    </div>
                </Tilt3D>
            </div>
        </div>
    );
}
