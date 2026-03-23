"use client";

import { useEffect, useMemo, useState, type HTMLAttributes } from "react";
import { KeyRound, Mail, ShieldCheck, X } from "lucide-react";

import type {
  AccountStepUpChallenge,
  AccountStepUpSubmission,
  UserStepUpSecondaryMethod,
} from "@/app/dashboard/settings/account-api";

type Props = {
  open: boolean;
  busy?: boolean;
  error?: string | null;
  title: string;
  description: string;
  challenge: AccountStepUpChallenge | null;
  onCancel: () => void;
  onSubmit: (payload: AccountStepUpSubmission) => void | Promise<void>;
};

const METHOD_COPY: Record<
  UserStepUpSecondaryMethod,
  {
    label: string;
    helper: string;
    placeholder: string;
    inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
    icon: typeof Mail;
  }
> = {
  email: {
    label: "Email",
    helper: "Enter the 6-digit code sent to your email.",
    placeholder: "000000",
    inputMode: "numeric",
    icon: Mail,
  },
  totp: {
    label: "Authenticator",
    helper: "Enter the 6-digit code from your authenticator app.",
    placeholder: "000000",
    inputMode: "numeric",
    icon: ShieldCheck,
  },
  recovery_code: {
    label: "Recovery Code",
    helper: "Enter the one-time recovery code you saved.",
    placeholder: "ABCD-EFGH",
    icon: KeyRound,
  },
};

export function UserStepUpDialog({
  open,
  busy = false,
  error = null,
  title,
  description,
  challenge,
  onCancel,
  onSubmit,
}: Props) {
  const defaultMethod = useMemo<UserStepUpSecondaryMethod | null>(() => {
    if (!challenge?.secondaryMethods.length) {
      return null;
    }

    if (challenge.secondaryMethods.includes("totp")) {
      return "totp";
    }

    return challenge.secondaryMethods[0];
  }, [challenge]);

  const [password, setPassword] = useState("");
  const [method, setMethod] = useState<UserStepUpSecondaryMethod | null>(defaultMethod);
  const [value, setValue] = useState("");

  useEffect(() => {
    if (!open) {
      setPassword("");
      setValue("");
      return;
    }

    setMethod(defaultMethod);
  }, [defaultMethod, open]);

  if (!open || !challenge) {
    return null;
  }

  const activeMethod = method && challenge.secondaryMethods.includes(method) ? method : null;
  const activeCopy = activeMethod ? METHOD_COPY[activeMethod] : null;
  const ActiveIcon = activeCopy?.icon;
  const canSubmit =
    (!challenge.requiresPassword || password.trim().length > 0) &&
    (!challenge.requiresSecondaryFactor || (activeMethod && value.trim().length > 0));

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-[2rem] border border-zinc-800 bg-zinc-950 p-6 shadow-2xl shadow-black/40">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-amber-300">Step-Up Auth</p>
            <h2 className="mt-2 text-2xl font-black text-white">{title}</h2>
            <p className="mt-2 text-sm text-zinc-400">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition-colors hover:text-white disabled:opacity-50"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {challenge.requiresPassword ? (
          <label className="block space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Current Password</span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                autoFocus={!challenge.requiresSecondaryFactor}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Your current password"
                className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 py-3 pl-11 pr-4 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-400/30"
              />
            </div>
          </label>
        ) : null}

        {challenge.requiresSecondaryFactor ? (
          <div className="mt-5 space-y-4">
            {challenge.secondaryMethods.length > 1 ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {challenge.secondaryMethods.map((option) => {
                  const OptionIcon = METHOD_COPY[option].icon;
                  const selected = option === activeMethod;

                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setMethod(option)}
                      disabled={busy}
                      className={`rounded-2xl border px-4 py-4 text-left transition-colors ${
                        selected
                          ? "border-amber-400/40 bg-amber-400/10 text-white"
                          : "border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <OptionIcon className={`h-4 w-4 ${selected ? "text-amber-200" : "text-zinc-500"}`} />
                        <span className="text-sm font-bold">{METHOD_COPY[option].label}</span>
                      </div>
                      <p className="mt-2 text-xs text-zinc-400">{METHOD_COPY[option].helper}</p>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <label className="block space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {activeCopy?.label || "Verification"}
              </span>
              <div className="relative">
                {ActiveIcon ? (
                  <ActiveIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                ) : null}
                <input
                  autoFocus={challenge.requiresSecondaryFactor}
                  type="text"
                  inputMode={activeCopy?.inputMode}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  placeholder={activeCopy?.placeholder || "Verification value"}
                  className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 py-3 pl-11 pr-4 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-amber-400/30"
                />
              </div>
              <p className="text-xs text-zinc-500">{activeCopy?.helper}</p>
            </label>

            {activeMethod === "email" && challenge.emailSent ? (
              <div className="rounded-2xl border border-blue-500/20 bg-blue-500/10 px-4 py-3 text-sm text-blue-100">
                A security code was sent to your account.
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300">
            {error}
          </div>
        ) : null}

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
            onClick={() =>
              onSubmit({
                ...(challenge.requiresPassword ? { password: password.trim() } : {}),
                ...(challenge.requiresSecondaryFactor && activeMethod ? { method: activeMethod, value: value.trim() } : {}),
              })
            }
            disabled={busy || !canSubmit}
            className="rounded-2xl bg-amber-400 px-4 py-3 text-sm font-bold text-zinc-950 transition-colors hover:bg-amber-300 disabled:opacity-60"
          >
            Verify and Continue
          </button>
        </div>
      </div>
    </div>
  );
}


