"use client";

import { useState, useCallback } from "react";
import { ToggleRight, AlertTriangle } from "lucide-react";

import { AdminStepUpDialog } from "@/components/admin/AdminStepUpDialog";
import { getAdminMutationError, isAdminStepUpErrorCode } from "@/lib/admin/client-step-up";
import { adminMutationFetch, withAdminStepUp } from "@/lib/admin/client-fetch";
import { type AdminStepUpPayload } from "@/lib/admin/mutation-security";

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

type PendingFlagToggle = {
    key: string;
    newValue: boolean;
    label: string;
    action: string;
};

export function FeatureFlagsClient({ flags: initialFlags }: Props) {
    const [flags, setFlags] = useState(initialFlags);
    const [loading, setLoading] = useState<string | null>(null);
    const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [pendingToggle, setPendingToggle] = useState<PendingFlagToggle | null>(null);
    const [stepUpBusy, setStepUpBusy] = useState(false);
    const [stepUpError, setStepUpError] = useState<string | null>(null);

    const toggleFlag = useCallback(
        async (key: string, newValue: boolean) => {
            const flag = flags.find((f) => f.key === key);
            if (!flag) return;

            const action = newValue ? "AKTIF" : "DEVRE DISI";
            if (!confirm(`"${flag.label}" ozelligini ${action} yapmak istediginize emin misiniz?`)) return;

            setMessage(null);
            setStepUpError(null);
            setPendingToggle({ key, newValue, label: flag.label, action });
        },
        [flags]
    );

    const submitToggle = useCallback(
        async (stepUp: AdminStepUpPayload) => {
            if (!pendingToggle) return;

            setStepUpBusy(true);
            setLoading(pendingToggle.key);
            setMessage(null);

            try {
                const res = await adminMutationFetch("/api/admin/infrastructure/flags", {
                    method: "POST",
                    json: withAdminStepUp(
                        { key: pendingToggle.key, enabled: pendingToggle.newValue },
                        stepUp
                    ),
                });
                const data = await res.json().catch(() => null);

                if (!res.ok) {
                    const nextError = getAdminMutationError(data, "Hata olustu.");
                    if (isAdminStepUpErrorCode(data?.code)) {
                        setStepUpError(nextError);
                        return;
                    }

                    setPendingToggle(null);
                    setMessage({ type: "error", text: nextError });
                    return;
                }

                setFlags((prev) =>
                    prev.map((flag) =>
                        flag.key === pendingToggle.key
                            ? { ...flag, enabled: pendingToggle.newValue }
                            : flag
                    )
                );
                setPendingToggle(null);
                setStepUpError(null);
                setMessage({ type: "success", text: `${pendingToggle.label} ${pendingToggle.action} yapildi.` });
            } catch {
                setPendingToggle(null);
                setMessage({ type: "error", text: "Baglanti hatasi." });
            } finally {
                setStepUpBusy(false);
                setLoading(null);
            }
        },
        [pendingToggle]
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

            <AdminStepUpDialog
                open={pendingToggle !== null}
                busy={stepUpBusy}
                error={stepUpError}
                title="Feature Flag Degisikligi"
                description="Feature flag guncelleme kritik bir islemdir. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin."
                onCancel={() => {
                    if (stepUpBusy) return;
                    setStepUpError(null);
                    setPendingToggle(null);
                }}
                onSubmit={submitToggle}
            />
        </div>
    );
}
