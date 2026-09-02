"use client";

import { Suspense, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { cn } from "@/lib/utils";

type TwoFactorMethod = "email" | "totp" | "recovery_code";

const METHOD_ORDER: TwoFactorMethod[] = ["email", "totp", "recovery_code"];

const METHOD_COPY: Record<
  TwoFactorMethod,
  {
    label: string;
    helper: string;
    placeholder: string;
    maxLength: number;
  }
> = {
  email: {
    label: "E-posta",
    helper: "E-posta adresinize gonderilen 6 haneli kodu girin.",
    placeholder: "000000",
    maxLength: 6,
  },
  totp: {
    label: "Authenticator",
    helper: "Authenticator uygulamanizdaki 6 haneli kodu girin.",
    placeholder: "000000",
    maxLength: 6,
  },
  recovery_code: {
    label: "Recovery Code",
    helper: "Kaydettiginiz tek kullanimlik recovery code'u girin.",
    placeholder: "ABCD-EFGH",
    maxLength: 32,
  },
};

function pickInitialTwoFactorMethod(methods: TwoFactorMethod[]) {
  for (const candidate of METHOD_ORDER) {
    if (methods.includes(candidate)) {
      return candidate;
    }
  }
  return "email";
}

function resolveNotice(searchParams: ReturnType<typeof useSearchParams>) {
  const verified = searchParams.get("verified");
  const emailChanged = searchParams.get("emailChanged");
  const reason = searchParams.get("reason");

  if (verified === "1") return { type: "success" as const, text: "E-posta dogrulandi. Giris yapabilirsiniz." };
  if (verified === "0") return { type: "error" as const, text: "Dogrulama linki gecersiz veya suresi dolmus." };
  if (emailChanged === "1") return { type: "success" as const, text: "E-posta adresiniz guncellendi." };
  if (emailChanged === "0") return { type: "error" as const, text: "E-posta degisimi dogrulanamadi." };
  if (reason === "session_expired") {
    return { type: "warn" as const, text: "Oturumunuz sona erdi. Devam etmek icin yeniden giris yapin." };
  }
  if (reason === "banned") {
    return { type: "error" as const, text: "Bu hesabin erisimi kisitlandi. Destek ile iletisime gecin." };
  }
  return null;
}

async function readResponseJson(response: Response) {
  const raw = await response.text();
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || undefined;
  const notice = useMemo(() => resolveNotice(searchParams), [searchParams]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [availableMethods, setAvailableMethods] = useState<TwoFactorMethod[]>([]);
  const [twoFactorMethod, setTwoFactorMethod] = useState<TwoFactorMethod>("email");
  const [loginChallenge, setLoginChallenge] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const activeMethod = availableMethods.includes(twoFactorMethod)
    ? twoFactorMethod
    : pickInitialTwoFactorMethod(availableMethods);
  const activeCopy = METHOD_COPY[activeMethod];

  const navigateToTarget = (target: string | null | undefined) => {
    const resolvedTarget = target || callbackUrl || "/dashboard";

    if (resolvedTarget.startsWith("http")) {
      window.location.href = resolvedTarget;
      return;
    }
    router.push(resolvedTarget);
  };

  const requestTwoFactor = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, callbackUrl }),
      });
      const data = await readResponseJson(response);

      if (!response.ok) {
        setError(typeof data?.message === "string" ? data.message : "Giris basarisiz.");
        return;
      }

      if (data?.requiresTwoFactor) {
        const methods = Array.isArray(data?.methods)
          ? data.methods.filter((method: unknown): method is TwoFactorMethod =>
              method === "email" || method === "totp" || method === "recovery_code"
            )
          : [];
        const initialMethod = pickInitialTwoFactorMethod(methods);

        setAvailableMethods(methods);
        setTwoFactorRequired(true);
        setTwoFactorMethod(initialMethod);
        setLoginChallenge(typeof data?.challenge === "string" ? data.challenge : null);
        setCode("");
        setInfo(initialMethod === "email" ? "E-posta adresinize guvenlik kodu gonderildi." : METHOD_COPY[initialMethod].helper);
        return;
      }

      navigateToTarget(typeof data?.redirectUrl === "string" ? data.redirectUrl : undefined);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await requestTwoFactor();
  };

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setInfo(activeMethod === "email" ? "E-posta kodu kontrol ediliyor..." : null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, callbackUrl, method: activeMethod, challenge: loginChallenge }),
      });
      const data = await readResponseJson(response);

      if (!response.ok) {
        setError(typeof data?.message === "string" ? data.message : "Kod dogrulanamadi.");
        return;
      }

      navigateToTarget(typeof data?.redirectUrl === "string" ? data.redirectUrl : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 flex w-full flex-col gap-6 rounded-[30px] p-6 sm:p-8 md:p-10">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">Guvenli oturum</p>
        <h1 className="text-[2rem] font-semibold leading-tight tracking-[-0.02em] text-white">Hesabina giris yap</h1>
        <p className="form-helper">Maps scraping, enrichment ve export akisina kaldigin yerden devam et.</p>
      </div>

      {notice ? (
        <div
          className={cn(
            "status-notice",
            notice.type === "success"
              ? "border-white/20 bg-white/5 text-white"
              : notice.type === "warn"
                ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
                : "border-rose-900 bg-rose-950/20 text-rose-500"
          )}
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      ) : null}

      {!twoFactorRequired ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="form-label">E-posta</label>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="email"
              placeholder="ornek@firma.com"
              className="input-field h-12"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <label className="form-label">Sifre</label>
              <Link href="/auth/forgot" className="text-sm font-medium text-zinc-400 transition-colors hover:text-white">
                Sifremi unuttum?
              </Link>
            </div>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                autoComplete="current-password"
                placeholder="Sifreni gir"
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
          </div>

          {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}

          <button type="submit" disabled={loading} className="btn-primary h-12 w-full">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Giris yap
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerify} className="flex flex-col gap-5">
          <div className="space-y-2">
            <h2 className="text-2xl font-medium tracking-[-0.02em] text-white">Iki adimli dogrulama</h2>
            <p className="form-helper">{activeCopy.helper}</p>
          </div>

          <div className="rounded-btn border border-border bg-muted p-1">
            <div className={`grid gap-1 ${availableMethods.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
              {METHOD_ORDER.filter((method) => availableMethods.includes(method)).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => {
                    setTwoFactorMethod(method);
                    setCode("");
                    setInfo(method === "email" ? "E-posta adresinize guvenlik kodu gonderildi." : METHOD_COPY[method].helper);
                  }}
                  className={cn(
                    "rounded-[10px] px-3 py-2 text-sm font-medium transition-all",
                    activeMethod === method
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {METHOD_COPY[method].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="form-label">Dogrulama degeri</label>
            <input
              type="text"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
              maxLength={activeCopy.maxLength}
              autoComplete={activeMethod === "recovery_code" ? "off" : "one-time-code"}
              placeholder={activeCopy.placeholder}
              className={cn(
                "input-field h-14 text-center font-mono",
                activeMethod === "recovery_code" ? "text-lg tracking-[0.2em]" : "text-2xl tracking-[0.35em]"
              )}
            />
          </div>

          {error ? <p className="text-sm font-medium text-rose-600">{error}</p> : null}
          {info ? <p className="form-helper">{info}</p> : null}

          <div className="flex flex-col gap-3">
            <button type="submit" disabled={loading} className="btn-primary h-12 w-full">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Dogrula
            </button>

            {availableMethods.includes("email") ? (
              <button type="button" onClick={requestTwoFactor} disabled={loading} className="btn-secondary h-12 w-full">
                E-posta kodunu yeniden gonder
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                setTwoFactorRequired(false);
                setAvailableMethods([]);
                setCode("");
                setInfo(null);
                setError(null);
              }}
              className="btn-secondary h-12 w-full"
            >
              Geri don
            </button>
          </div>
        </form>
      )}

      {!twoFactorRequired ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          <span className="text-zinc-400">Hesabin yok mu?</span>
          <Link href="/auth/signup" className="font-semibold text-primary transition-colors hover:text-primary/80">
            Hesap olustur
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export default function SignInPage() {
  return (
    <AuthShell
      eyebrow="Secure access"
      title="Ekibini tekrar pipeline akisina bagla."
      description="Giris yaptiktan sonra scraping, enrichment ve export operasyonlarini kaldigin yerden surdur."
      backHref="/"
      backLabel="Ana sayfa"
      highlights={["Canli veri akisi", "CRM-ready export", "AI workflow otomasyonu"]}
    >
      <Suspense fallback={<div className="relative z-10 p-8 text-sm font-medium text-zinc-400">Yukleniyor...</div>}>
        <SignInForm />
      </Suspense>
    </AuthShell>
  );
}
