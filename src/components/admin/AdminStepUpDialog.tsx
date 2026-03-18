"use client";

import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, X } from "lucide-react";

import { type AdminStepUpMethod, type AdminStepUpPayload } from "@/lib/admin/mutation-security";

type Props = {
  open: boolean;
  busy?: boolean;
  error?: string | null;
  title: string;
  description: string;
  onCancel: () => void;
  onSubmit: (payload: AdminStepUpPayload) => void | Promise<void>;
};

const METHOD_COPY: Record<
  AdminStepUpMethod,
  {
    label: string;
    helper: string;
    placeholder: string;
    inputType: "password" | "text";
    icon: typeof KeyRound;
  }
> = {
  password: {
    label: "Sifre",
    helper: "Mevcut sifrenizle yeniden dogrulayin.",
    placeholder: "Mevcut sifreniz",
    inputType: "password",
    icon: KeyRound,
  },
  totp: {
    label: "TOTP",
    helper: "Authenticator uygulamanizdaki 6 haneli kodu girin.",
    placeholder: "123456",
    inputType: "text",
    icon: ShieldCheck,
  },
};

export function AdminStepUpDialog({ open, busy = false, error = null, title, description, onCancel, onSubmit }: Props) {
  const [method, setMethod] = useState<AdminStepUpMethod>("password");
  const [value, setValue] = useState("");

  useEffect(() => {
    if (!open) {
      setMethod("password");
      setValue("");
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const activeCopy = METHOD_COPY[method];
  const ActiveIcon = activeCopy.icon;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-[2rem] border border-zinc-800 bg-zinc-950 p-6 shadow-2xl shadow-black/40">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-red-400">Step-Up Auth</p>
            <h2 className="mt-2 text-2xl font-black text-white">{title}</h2>
            <p className="mt-2 text-sm text-zinc-400">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition-colors hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {(["password", "totp"] as const).map((option) => {
            const OptionIcon = METHOD_COPY[option].icon;
            const selected = option === method;

            return (
              <button
                key={option}
                type="button"
                onClick={() => setMethod(option)}
                disabled={busy}
                className={`rounded-2xl border px-4 py-4 text-left transition-colors ${
                  selected
                    ? "border-red-500/40 bg-red-500/10 text-white"
                    : "border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  <OptionIcon className={`h-4 w-4 ${selected ? "text-red-300" : "text-zinc-500"}`} />
                  <span className="text-sm font-bold">{METHOD_COPY[option].label}</span>
                </div>
                <p className="mt-2 text-xs text-zinc-400">{METHOD_COPY[option].helper}</p>
              </button>
            );
          })}
        </div>

        <label className="mt-5 block space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Dogrulama</span>
          <div className="relative">
            <ActiveIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              autoFocus
              type={activeCopy.inputType}
              inputMode={method === "totp" ? "numeric" : undefined}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={activeCopy.placeholder}
              className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 py-3 pl-11 pr-4 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
            />
          </div>
          <p className="text-xs text-zinc-500">{activeCopy.helper}</p>
        </label>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300">
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm font-bold text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            Vazgec
          </button>
          <button
            type="button"
            onClick={() => onSubmit({ method, value: value.trim() })}
            disabled={busy || value.trim().length === 0}
            className="rounded-2xl bg-red-500 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-60"
          >
            Dogrula ve Devam Et
          </button>
        </div>
      </div>
    </div>
  );
}
