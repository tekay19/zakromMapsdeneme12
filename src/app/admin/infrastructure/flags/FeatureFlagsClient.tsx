"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ToggleRight, AlertTriangle } from "lucide-react";

type Flag = {
    key: string;
    label: string;
    description: string;
    defaultValue: boolean;
    enabled: boolean;
};

type Props = {
    flags: Flag[];
};

export function FeatureFlagsClient({ flags: initialFlags }: Props) {
    const router = useRouter();
    const [flags, setFlags] = useState(initialFlags);
    const [loading, setLoading] = useState<string | null>(null);
    const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

    const toggleFlag = useCallback(
        async (key: string, newValue: boolean) => {
            const flag = flags.find((f) => f.key === key);
            if (!flag) return;

            const action = newValue ? "AKTIF" : "DEVRE DISI";
            if (!confirm(`"${flag.label}" ozelligini ${action} yapmak istediginize emin misiniz?`)) return;

            setLoading(key);
            setMessage(null);

            try {
                const res = await fetch("/api/admin/flags", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ name: key, enabled: newValue }),
                });
                const data = await res.json();

                if (res.ok) {
                    setFlags((prev) =>
                        prev.map((f) => (f.key === key ? { ...f, enabled: newValue } : f))
                    );
                    setMessage({ type: "success", text: `${flag.label} ${action} yapildi.` });
                } else {
                    setMessage({ type: "error", text: data.error || "Hata olustu." });
                }
            } catch {
                setMessage({ type: "error", text: "Baglanti hatasi." });
            }

            setLoading(null);
        },
        [flags]
    );

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-black tracking-tight">Feature Flags</h1>
                <p className="text-foreground/50 mt-1">
                    Sistem ozelliklerini restart atmadan anlik acip kapatabilirsiniz
                </p>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-500/5 border border-amber-500/20">
                <AlertTriangle className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" />
                <p className="text-sm text-amber-600 dark:text-amber-400">
                    Bu degisiklikler anlik olarak uygulanir. Dikkatli olun — yanlis bir flag degisikligi sistemi etkileyebilir.
                </p>
            </div>

            {message && (
                <div
                    className={`p-3 rounded-xl text-sm font-semibold ${message.type === "success"
                            ? "bg-green-500/10 text-green-600"
                            : "bg-red-500/10 text-red-600"
                        }`}
                >
                    {message.text}
                </div>
            )}

            <div className="space-y-3">
                {flags.map((flag) => (
                    <div
                        key={flag.key}
                        className="flex items-center justify-between p-5 rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10"
                    >
                        <div className="flex items-center gap-4">
                            <ToggleRight
                                className={`w-5 h-5 ${flag.enabled ? "text-green-500" : "text-foreground/30"}`}
                            />
                            <div>
                                <p className="text-sm font-bold">{flag.label}</p>
                                <p className="text-xs text-foreground/40">{flag.description}</p>
                                <p className="text-xs font-mono text-foreground/30 mt-0.5">{flag.key}</p>
                            </div>
                        </div>
                        <button
                            onClick={() => toggleFlag(flag.key, !flag.enabled)}
                            disabled={loading === flag.key}
                            className={`relative w-14 h-7 rounded-full transition-colors ${flag.enabled ? "bg-green-500" : "bg-foreground/20"
                                } ${loading === flag.key ? "opacity-50" : ""}`}
                        >
                            <span
                                className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${flag.enabled ? "translate-x-7" : "translate-x-0"
                                    }`}
                            />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}
