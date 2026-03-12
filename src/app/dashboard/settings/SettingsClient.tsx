"use client";

import { type ComponentType, type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  Plus,
  ShieldCheck,
  Smartphone,
  Sun,
  User,
  Zap,
} from "lucide-react";
import {
  useDashboardData,
  type DashboardApiKeyStatus,
  type DashboardCreditSummary,
} from "@/components/dashboard/DashboardDataProvider";
import { PLANS, type SubscriptionTier, resolveSubscriptionTier } from "@/lib/plans";
import { cn } from "@/lib/utils";
import {
  dashboardCheckoutRequest,
  dashboardGenerateApiKeyRequest,
  dashboardPortalRequest,
  dashboardRevokeApiKeyRequest,
  dashboardTopupRequest,
} from "@/app/dashboard/dashboard-api";
import {
  AccountApiError,
  type AccountProfile,
  type SettingsTab,
  type TotpSetupPayload,
  changeAccountPassword,
  disableTotp,
  fetchAccountProfile,
  normalizeApiMessage,
  requestAccountDeletion,
  requestEmailChange,
  resolveInitialSettingsTab,
  setEmailTwoFactor,
  setupTotp,
  updateAccountName,
  verifyTotpCode,
} from "./account-api";

type CreditSummary = DashboardCreditSummary;

const TOPUP_PACKS = [
  { id: "pack_1000" as const, credits: 1000, label: "1.000 Kredi" },
  { id: "pack_5000" as const, credits: 5000, label: "5.000 Kredi" },
  { id: "pack_20000" as const, credits: 20000, label: "20.000 Kredi" },
];

const TAB_ITEMS: Array<{ id: SettingsTab; label: string; icon: ComponentType<{ className?: string }> }> = [
  { id: "general", label: "Genel", icon: User },
  { id: "security", label: "Guvenlik", icon: ShieldCheck },
  { id: "billing", label: "Faturalandirma", icon: CreditCard },
  { id: "api", label: "API", icon: KeyRound },
];

function toErrorMessage(error: unknown, fallback: string) {
  if (error instanceof AccountApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function SettingsClient() {
  const searchParams = useSearchParams();
  const initialTab = useMemo<SettingsTab>(() => resolveInitialSettingsTab(searchParams), [searchParams]);
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme !== "light";

  const { getCreditSummary, getApiKeyStatus, invalidate } = useDashboardData();

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [bootLoading, setBootLoading] = useState(true);

  const [summary, setSummary] = useState<CreditSummary | null>(null);
  const [billingLoading, setBillingLoading] = useState(true);
  const [commerceBusy, setCommerceBusy] = useState<string | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);

  const [apiStatus, setApiStatus] = useState<DashboardApiKeyStatus | null>(null);
  const [newApiKey, setNewApiKey] = useState<string | null>(null);
  const [apiNotice, setApiNotice] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailChangeBusy, setEmailChangeBusy] = useState(false);
  const [emailChangeNeedsOtp, setEmailChangeNeedsOtp] = useState(false);
  const [emailChangeMethods, setEmailChangeMethods] = useState<Array<"email" | "totp">>([]);
  const [emailChangeError, setEmailChangeError] = useState<string | null>(null);
  const [emailChangeNotice, setEmailChangeNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const [email2faBusy, setEmail2faBusy] = useState(false);
  const [email2faError, setEmail2faError] = useState<string | null>(null);
  const [email2faNotice, setEmail2faNotice] = useState<string | null>(null);

  const [totpSetupState, setTotpSetupState] = useState<TotpSetupPayload | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpNotice, setTotpNotice] = useState<string | null>(null);
  const [confirmDisableTotp, setConfirmDisableTotp] = useState(false);

  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteOtp, setDeleteOtp] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteNeedsOtp, setDeleteNeedsOtp] = useState(false);
  const [deleteMethods, setDeleteMethods] = useState<Array<"email" | "totp">>([]);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  const refreshBilling = useCallback(
    async (force = false) => {
      setBillingLoading(true);
      try {
        const [nextSummary, nextApiStatus] = await Promise.all([
          getCreditSummary({ force }),
          getApiKeyStatus({ force }).catch(() => ({ hasKey: false })),
        ]);
        setSummary(nextSummary);
        setApiStatus(nextApiStatus);
      } finally {
        setBillingLoading(false);
      }
    },
    [getApiKeyStatus, getCreditSummary]
  );

  const refreshProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const nextProfile = await fetchAccountProfile();
      setProfile(nextProfile);
    } catch (error) {
      setProfileError(toErrorMessage(error, "Hesap bilgileri yuklenemedi."));
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setBootLoading(true);
      await Promise.all([
        refreshBilling().catch((error) => {
          if (!cancelled) {
            setBillingError(toErrorMessage(error, "Faturalandirma bilgileri yuklenemedi."));
          }
        }),
        refreshProfile(),
      ]);

      if (!cancelled) {
        setBootLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshBilling, refreshProfile]);

  useEffect(() => {
    if (profile?.name !== undefined) {
      setName(profile.name || "");
    }
  }, [profile?.name]);

  const successParam = searchParams.get("success");
  const canceledParam = searchParams.get("canceled");
  const topupParam = searchParams.get("topup");

  const banner = useMemo(() => {
    if (successParam === "true") return { tone: "success" as const, text: "Odeme basarili. Planiniz guncellendi." };
    if (canceledParam === "true") return { tone: "warn" as const, text: "Odeme iptal edildi." };
    if (topupParam === "success") return { tone: "success" as const, text: "Kredi yukleme basarili. Bakiyeniz guncellendi." };
    if (topupParam === "canceled") return { tone: "warn" as const, text: "Kredi yukleme iptal edildi." };
    return null;
  }, [canceledParam, successParam, topupParam]);

  useEffect(() => {
    if (!banner) return;
    setActiveTab("billing");
    invalidate(["creditSummary", "apiKeyStatus"]);
    refreshBilling(true).catch((error) => {
      setBillingError(toErrorMessage(error, "Faturalandirma bilgileri yenilenemedi."));
    });
  }, [banner, invalidate, refreshBilling]);

  const tier = resolveSubscriptionTier(summary?.subscriptionTier) as SubscriptionTier;
  const plan = PLANS[tier] || PLANS.FREE;
  const credits = summary?.currentCredits ?? 0;

  const progress = useMemo(() => {
    const denom = Math.max(1, plan.credits);
    return Math.max(0, Math.min(1, credits / denom));
  }, [credits, plan.credits]);

  const handlePlan = async (nextTier: SubscriptionTier) => {
    setBillingError(null);
    setCommerceBusy(`plan:${nextTier}`);
    try {
      const res = await dashboardCheckoutRequest(nextTier);
      if (res?.url) {
        invalidate(["creditSummary", "apiKeyStatus", "analyticsSummary"]);
        window.location.href = res.url;
      }
    } catch (error) {
      setBillingError(toErrorMessage(error, "Odeme baslatilamadi."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handlePortal = async () => {
    setBillingError(null);
    setCommerceBusy("portal");
    try {
      const res = await dashboardPortalRequest();
      if (res?.url) {
        window.location.href = res.url;
        return;
      }
      setBillingError(normalizeApiMessage(res, "Portal acilamadi."));
    } catch (error) {
      setBillingError(toErrorMessage(error, "Portal acilamadi."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handleTopup = async (packId: (typeof TOPUP_PACKS)[number]["id"]) => {
    setBillingError(null);
    setCommerceBusy(`topup:${packId}`);
    try {
      const res = await dashboardTopupRequest(packId);
      if (res?.url) {
        invalidate(["creditSummary", "analyticsSummary"]);
        window.location.href = res.url;
      }
    } catch (error) {
      setBillingError(toErrorMessage(error, "Kredi yukleme baslatilamadi."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handleGenerateApiKey = async () => {
    setApiNotice(null);
    setApiError(null);
    setNewApiKey(null);
    setCommerceBusy("api:gen");

    try {
      const res = await dashboardGenerateApiKeyRequest();
      setNewApiKey(res.apiKey);
      setApiNotice("Yeni API anahtari olusturuldu.");
      invalidate(["apiKeyStatus"]);
      await refreshBilling(true);
    } catch (error) {
      setApiError(toErrorMessage(error, "API anahtari olusturulamadi."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handleRevokeApiKey = async () => {
    setApiNotice(null);
    setApiError(null);
    setNewApiKey(null);
    setCommerceBusy("api:revoke");

    try {
      await dashboardRevokeApiKeyRequest();
      setApiNotice("API anahtari iptal edildi.");
      invalidate(["apiKeyStatus"]);
      await refreshBilling(true);
    } catch (error) {
      setApiError(toErrorMessage(error, "API anahtari iptal edilemedi."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handleNameSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameBusy(true);
    setNameError(null);
    setNameNotice(null);

    try {
      await updateAccountName(name);
      await refreshProfile();
      setNameNotice("Profil bilgileri guncellendi.");
    } catch (error) {
      setNameError(toErrorMessage(error, "Profil bilgileri guncellenemedi."));
    } finally {
      setNameBusy(false);
    }
  };

  const handleEmailChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailChangeBusy(true);
    setEmailChangeError(null);
    setEmailChangeNotice(null);

    if (!newEmail.trim()) {
      setEmailChangeError("Yeni e-posta adresi gerekli.");
      setEmailChangeBusy(false);
      return;
    }

    if (profile?.hasPassword && !emailPassword) {
      setEmailChangeError("E-posta degisikligi icin mevcut sifre gerekli.");
      setEmailChangeBusy(false);
      return;
    }

    if (!profile?.hasPassword && emailChangeNeedsOtp && !emailOtp) {
      setEmailChangeError("Dogrulama kodu gerekli.");
      setEmailChangeBusy(false);
      return;
    }

    try {
      const result = await requestEmailChange({
        newEmail: newEmail.trim(),
        password: profile?.hasPassword ? emailPassword : undefined,
        otp: !profile?.hasPassword ? emailOtp : undefined,
      });

      if (result.requiresTwoFactor) {
        setEmailChangeNeedsOtp(true);
        setEmailChangeMethods(result.methods);
        setEmailChangeNotice(result.message);
        return;
      }

      setEmailChangeNeedsOtp(false);
      setEmailChangeMethods([]);
      setEmailOtp("");
      setEmailPassword("");
      setEmailChangeNotice(result.message);
    } catch (error) {
      setEmailChangeError(toErrorMessage(error, "E-posta degisikligi basarisiz."));
    } finally {
      setEmailChangeBusy(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordNotice(null);

    if (nextPassword !== confirmPassword) {
      setPasswordError("Yeni sifreler eslesmiyor.");
      setPasswordBusy(false);
      return;
    }

    if (profile?.hasPassword && !currentPassword) {
      setPasswordError("Mevcut sifre gerekli.");
      setPasswordBusy(false);
      return;
    }

    try {
      await changeAccountPassword(currentPassword, nextPassword);
      setCurrentPassword("");
      setNextPassword("");
      setConfirmPassword("");
      setPasswordNotice("Sifreniz basariyla guncellendi.");
      await refreshProfile();
    } catch (error) {
      setPasswordError(toErrorMessage(error, "Sifre guncellenemedi."));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleToggleEmail2fa = async () => {
    if (!profile) return;

    setEmail2faBusy(true);
    setEmail2faError(null);
    setEmail2faNotice(null);

    try {
      await setEmailTwoFactor(!profile.twoFactorEmailEnabled);
      await refreshProfile();
      setEmail2faNotice(profile.twoFactorEmailEnabled ? "E-posta 2FA devre disi birakildi." : "E-posta 2FA etkinlestirildi.");
    } catch (error) {
      setEmail2faError(toErrorMessage(error, "E-posta 2FA guncellenemedi."));
    } finally {
      setEmail2faBusy(false);
    }
  };

  const handleTotpSetup = async () => {
    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);
    setConfirmDisableTotp(false);

    try {
      const payload = await setupTotp();
      setTotpSetupState(payload);
    } catch (error) {
      setTotpError(toErrorMessage(error, "Authenticator kurulumu baslatilamadi."));
    } finally {
      setTotpBusy(false);
    }
  };

  const handleTotpVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!totpSetupState) return;

    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);

    try {
      await verifyTotpCode(totpSetupState.secret, totpCode);
      setTotpSetupState(null);
      setTotpCode("");
      setTotpNotice("Authenticator etkinlestirildi.");
      await refreshProfile();
    } catch (error) {
      setTotpError(toErrorMessage(error, "Authenticator kodu dogrulanamadi."));
    } finally {
      setTotpBusy(false);
    }
  };

  const handleTotpDisable = async () => {
    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);

    try {
      await disableTotp();
      setConfirmDisableTotp(false);
      setTotpNotice("Authenticator devre disi birakildi.");
      await refreshProfile();
    } catch (error) {
      setTotpError(toErrorMessage(error, "Authenticator devre disi birakilamadi."));
    } finally {
      setTotpBusy(false);
    }
  };

  const handleDeleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDeleteBusy(true);
    setDeleteError(null);
    setDeleteNotice(null);

    if (deleteConfirmText !== "DELETE") {
      setDeleteError('Onay metni olarak "DELETE" yazmalisiniz.');
      setDeleteBusy(false);
      return;
    }

    if (profile?.hasPassword && !deletePassword) {
      setDeleteError("Hesabi silmek icin mevcut sifre gerekli.");
      setDeleteBusy(false);
      return;
    }

    if (!profile?.hasPassword && deleteNeedsOtp && !deleteOtp) {
      setDeleteError("Dogrulama kodu gerekli.");
      setDeleteBusy(false);
      return;
    }

    try {
      const result = await requestAccountDeletion({
        confirm: deleteConfirmText,
        password: profile?.hasPassword ? deletePassword : undefined,
        otp: !profile?.hasPassword ? deleteOtp : undefined,
      });

      if (result.requiresTwoFactor) {
        setDeleteNeedsOtp(true);
        setDeleteMethods(result.methods);
        setDeleteNotice(result.message);
        return;
      }

      await signOut({ callbackUrl: "/" });
    } catch (error) {
      setDeleteError(toErrorMessage(error, "Hesap silinemedi."));
    } finally {
      setDeleteBusy(false);
    }
  };

  if (bootLoading) {
    return (
      <div className="h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-transparent">
            Ayarlar
          </h1>
          <p className="text-muted-foreground mt-1">Hesap, guvenlik, faturalandirma ve API ayarlarinizi yonetin.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-card border border-border/40 dark:border-border/10 text-foreground/70 hover:text-foreground hover:bg-muted/50 dark:hover:bg-muted/30 transition-all"
            title={isDark ? "Light Mod" : "Dark Mod"}
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-primary" />}
            <span>{isDark ? "Light Mod" : "Dark Mod"}</span>
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all"
          >
            <Zap className="w-4 h-4" /> Kesfe Don
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-2 p-1.5 bg-card/80 dark:bg-card/60 rounded-2xl border border-border/40 dark:border-border/10 w-fit backdrop-blur-md">
        {TAB_ITEMS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
              activeTab === tab.id
                ? "bg-primary text-primary-foreground shadow-lg shadow-primary/25"
                : "text-foreground/60 hover:text-foreground hover:bg-muted/60 dark:hover:bg-muted/30"
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {banner ? (
        <div
          className={cn(
            "rounded-2xl border px-4 py-3 text-sm",
            banner.tone === "success"
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-yellow-500/20 bg-yellow-500/10 text-yellow-700 dark:text-yellow-200"
          )}
        >
          {banner.text}
        </div>
      ) : null}

      {profileError ? (
        <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
          {profileError}
        </div>
      ) : null}

      {activeTab === "general" && (
        <div className="space-y-6">
          <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6">
            <h2 className="text-lg font-bold text-foreground mb-4">Genel Profil</h2>

            <form onSubmit={handleNameSave} className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">Ad Soyad</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="Ad Soyad"
                  />
                </div>

                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">E-posta</label>
                  <input
                    type="email"
                    value={profile?.email || ""}
                    disabled
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-foreground/70 dark:text-foreground/70">
                <div>Kayit Tarihi: <span className="text-foreground/80">{formatDate(profile?.createdAt || null)}</span></div>
                <div>Son Giris: <span className="text-foreground/80">{formatDate(profile?.lastLoginAt || null)}</span></div>
                <div>Son IP: <span className="text-foreground/80">{profile?.lastLoginIp || "-"}</span></div>
              </div>

              {nameError ? <p className="text-sm text-red-400">{nameError}</p> : null}
              {nameNotice ? <p className="text-sm text-emerald-400">{nameNotice}</p> : null}

              <button
                type="submit"
                disabled={nameBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {nameBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Kaydet
              </button>
            </form>
          </div>

          <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">E-posta Degistir</h2>
            <p className="text-sm text-foreground/70 dark:text-foreground/70 mb-4">
              Yeni adrese dogrulama baglantisi gonderilir. Hesap tipinize gore sifre veya OTP istenebilir.
            </p>

            <form onSubmit={handleEmailChange} className="space-y-4 max-w-2xl">
              <div>
                <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">Yeni E-posta</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                  className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                  placeholder="yeni@ornek.com"
                />
              </div>

              {profile?.hasPassword ? (
                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">Mevcut Sifre</label>
                  <input
                    type="password"
                    value={emailPassword}
                    onChange={(event) => setEmailPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              ) : null}

              {!profile?.hasPassword && emailChangeNeedsOtp ? (
                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">
                    OTP Kodu {emailChangeMethods.length ? `(${emailChangeMethods.join(" + ")})` : ""}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={emailOtp}
                    onChange={(event) => setEmailOtp(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none tracking-[0.3em] text-center"
                    placeholder="000000"
                  />
                </div>
              ) : null}

              {emailChangeError ? <p className="text-sm text-red-400">{emailChangeError}</p> : null}
              {emailChangeNotice ? <p className="text-sm text-emerald-400">{emailChangeNotice}</p> : null}

              <button
                type="submit"
                disabled={emailChangeBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-foreground text-background hover:bg-foreground/85 px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {emailChangeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                E-postayi Guncelle
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === "security" && (
        <div className="space-y-6">
          <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Lock className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-foreground">Sifre Degistir</h2>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4 max-w-2xl">
              {profile?.hasPassword ? (
                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">Mevcut Sifre</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 px-4 py-3 text-sm text-blue-700 dark:text-blue-200">
                  Bu hesapta sifre tanimli degil. Yeni bir sifre belirleyebilirsiniz.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">Yeni Sifre</label>
                  <input
                    type="password"
                    value={nextPassword}
                    onChange={(event) => setNextPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
                <div>
                  <label className="text-xs text-foreground/60 dark:text-foreground/65 font-bold uppercase tracking-wider">Yeni Sifre Tekrar</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-foreground placeholder:text-foreground/50 dark:placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              <p className="text-xs text-foreground/70 dark:text-foreground/70">Sifre en az 10 karakter ve buyuk/kucuk harf, rakam, sembol icermelidir.</p>

              {passwordError ? <p className="text-sm text-red-400">{passwordError}</p> : null}
              {passwordNotice ? <p className="text-sm text-emerald-400">{passwordNotice}</p> : null}

              <button
                type="submit"
                disabled={passwordBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-foreground text-background hover:bg-foreground/85 px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {passwordBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Sifreyi Guncelle
              </button>
            </form>
          </div>

          <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Smartphone className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-foreground">Iki Asamali Dogrulama (2FA)</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-border/40 dark:border-border/10 bg-muted/30 dark:bg-muted/20 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Mail className="w-4 h-4 text-foreground/60" />
                  <h3 className="text-sm font-bold text-foreground">E-posta 2FA</h3>
                </div>
                <p className="text-xs text-foreground/60 dark:text-foreground/65 mb-4">Girislerde e-posta kodu sorulur.</p>

                <div className="flex items-center justify-between">
                  <span className={cn("text-xs font-bold uppercase", profile?.twoFactorEmailEnabled ? "text-emerald-400" : "text-foreground/50 dark:text-foreground/55")}>
                    {profile?.twoFactorEmailEnabled ? "Aktif" : "Pasif"}
                  </span>
                  <button
                    onClick={handleToggleEmail2fa}
                    disabled={email2faBusy || profileLoading}
                    className={cn(
                      "px-3 py-2 rounded-lg text-xs font-bold transition-all",
                      profile?.twoFactorEmailEnabled
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                        : "bg-muted/50 dark:bg-muted/30 text-foreground hover:bg-muted dark:hover:bg-muted/50"
                    )}
                  >
                    {email2faBusy ? "Isleniyor..." : profile?.twoFactorEmailEnabled ? "Devre Disi" : "Etkinlestir"}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-border/40 dark:border-border/10 bg-muted/30 dark:bg-muted/20 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Lock className="w-4 h-4 text-foreground/60" />
                  <h3 className="text-sm font-bold text-foreground">Authenticator</h3>
                </div>
                <p className="text-xs text-foreground/60 dark:text-foreground/65 mb-4">Google Authenticator veya benzeri TOTP uygulamalariyla kullanilir.</p>

                {!totpSetupState ? (
                  <div className="space-y-3">
                    <div className={cn("text-xs font-bold uppercase", profile?.twoFactorTotpEnabled ? "text-emerald-400" : "text-foreground/50 dark:text-foreground/55")}>
                      {profile?.twoFactorTotpEnabled ? "Aktif" : "Pasif"}
                    </div>

                    {!profile?.twoFactorTotpEnabled ? (
                      <button
                        onClick={handleTotpSetup}
                        disabled={totpBusy || profileLoading}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-muted/50 dark:bg-muted/30 text-foreground hover:bg-muted dark:hover:bg-muted/50 transition-all disabled:opacity-60"
                      >
                        {totpBusy ? "Kuruluyor..." : "Kur"}
                      </button>
                    ) : !confirmDisableTotp ? (
                      <button
                        onClick={() => setConfirmDisableTotp(true)}
                        disabled={totpBusy || profileLoading}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-red-500/10 text-red-300 hover:bg-red-500/20 transition-all disabled:opacity-60"
                      >
                        Devre Disi Birak
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleTotpDisable}
                          disabled={totpBusy || profileLoading}
                          className="px-3 py-2 rounded-lg text-xs font-bold bg-red-500 text-foreground hover:bg-red-600 transition-all disabled:opacity-60"
                        >
                          Onayla
                        </button>
                        <button
                          onClick={() => setConfirmDisableTotp(false)}
                          disabled={totpBusy}
                          className="px-3 py-2 rounded-lg text-xs font-bold bg-muted/50 dark:bg-muted/30 text-foreground hover:bg-muted dark:hover:bg-muted/50 transition-all"
                        >
                          Vazgec
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-foreground p-2 rounded-xl w-fit">
                      <img src={totpSetupState.qrDataUrl} alt="Authenticator QR" className="w-28 h-28" />
                    </div>

                    <form onSubmit={handleTotpVerify} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={totpCode}
                        onChange={(event) => setTotpCode(event.target.value)}
                        className="w-full h-11 rounded-lg bg-muted/50 dark:bg-black/25 border border-border/40 dark:border-border/15 px-3 text-center text-foreground tracking-[0.3em] focus:border-primary focus:outline-none"
                        placeholder="000000"
                      />
                      <button
                        type="submit"
                        disabled={totpBusy}
                className="px-3 h-11 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 transition-all disabled:opacity-60"
                      >
                        Onayla
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>

            {email2faError ? <p className="text-sm text-red-400 mt-4">{email2faError}</p> : null}
            {email2faNotice ? <p className="text-sm text-emerald-400 mt-4">{email2faNotice}</p> : null}
            {totpError ? <p className="text-sm text-red-400 mt-2">{totpError}</p> : null}
            {totpNotice ? <p className="text-sm text-emerald-400 mt-2">{totpNotice}</p> : null}
            <p className="text-xs text-foreground/60 dark:text-foreground/65 mt-3">Genel 2FA Durumu: {profile?.twoFactorEnabled ? "Aktif" : "Pasif"}</p>
          </div>

          <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-5 h-5 text-red-400" />
              <h2 className="text-lg font-bold text-foreground">Hesabi Sil</h2>
            </div>
          <p className="text-sm text-red-700/80 dark:text-red-200/70 mb-4">Bu islem geri alinamaz. Tum verileriniz kalici olarak silinir.</p>

            <form onSubmit={handleDeleteAccount} className="space-y-4 max-w-2xl">
              <div>
                  <label className="text-xs text-red-700/80 dark:text-red-200/70 font-bold uppercase tracking-wider">Onay icin DELETE yazin</label>
                <input
                  value={deleteConfirmText}
                  onChange={(event) => setDeleteConfirmText(event.target.value)}
                  className="mt-2 w-full h-11 rounded-xl bg-red-500/10 border border-red-500/20 px-3 text-foreground placeholder:text-red-400/60 dark:placeholder:text-red-300/60 focus:border-red-400 focus:outline-none"
                  placeholder="DELETE"
                />
              </div>

              {profile?.hasPassword ? (
                <div>
                  <label className="text-xs text-red-700/80 dark:text-red-200/70 font-bold uppercase tracking-wider">Mevcut Sifre</label>
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-red-500/10 border border-red-500/20 px-3 text-foreground placeholder:text-red-400/60 dark:placeholder:text-red-300/60 focus:border-red-400 focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              ) : null}

              {!profile?.hasPassword && deleteNeedsOtp ? (
                <div>
                  <label className="text-xs text-red-700/80 dark:text-red-200/70 font-bold uppercase tracking-wider">
                    OTP Kodu {deleteMethods.length ? `(${deleteMethods.join(" + ")})` : ""}
                  </label>
                  <input
                    type="text"
                    value={deleteOtp}
                    onChange={(event) => setDeleteOtp(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-red-500/10 border border-red-500/20 px-3 text-foreground tracking-[0.3em] text-center placeholder:text-red-400/60 dark:placeholder:text-red-300/60 focus:border-red-400 focus:outline-none"
                    placeholder="000000"
                    maxLength={6}
                  />
                </div>
              ) : null}

              {deleteError ? <p className="text-sm text-red-300">{deleteError}</p> : null}
              {deleteNotice ? <p className="text-sm text-yellow-700 dark:text-yellow-200">{deleteNotice}</p> : null}

              <button
                type="submit"
                disabled={deleteBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {deleteBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Hesabi Sil
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === "billing" && (
        <div className="space-y-6">
          {billingError ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
              {billingError}
            </div>
          ) : null}

          <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6 backdrop-blur-md">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-bold text-foreground">Mevcut Paket</h2>
                  <span className="text-[10px] font-black uppercase tracking-widest bg-primary/10 text-primary px-2 py-1 rounded-full">
                    {tier}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{plan.name}</p>
              </div>

              <div className="text-right">
                <div className="text-3xl font-black text-foreground tabular-nums">{credits.toLocaleString()}</div>
                <div className="text-xs text-muted-foreground uppercase font-bold">Kalan Kredi</div>
                <div className="mt-1 text-[11px] text-foreground/70 dark:text-foreground/70">Plan hakki: {plan.credits.toLocaleString()} / ay</div>
              </div>
            </div>

            <div className="mt-4">
              <div className="w-full bg-muted/60 dark:bg-muted/40 rounded-full h-2 overflow-hidden">
                <div className="bg-gradient-to-r from-primary to-purple-600 h-full" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-foreground/60 dark:text-foreground/65">
                <span>
                  {credits.toLocaleString()} / {plan.credits.toLocaleString()}
                </span>
              {credits < 25 ? <span className="text-yellow-700 dark:text-yellow-200">Dusuk bakiye</span> : null}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3">
              <button
                onClick={handlePortal}
                disabled={commerceBusy !== null || billingLoading}
                className="inline-flex items-center gap-2 bg-muted/50 dark:bg-muted/30 hover:bg-muted dark:hover:bg-muted/50 border border-border/40 dark:border-border/10 text-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {commerceBusy === "portal" ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                Aboneligi Yonet
              </button>
            </div>
          </div>

          {summary?.apiUsage && (
            <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6 backdrop-blur-md">
              <div className="flex items-center gap-2 mb-4">
                <ShieldCheck className={cn("w-5 h-5",
                  summary.apiUsage.state === "NORMAL" ? "text-emerald-400" :
                    summary.apiUsage.state === "WARNING" ? "text-yellow-400" :
                      summary.apiUsage.state === "CACHE_ONLY" ? "text-orange-400" : "text-red-400"
                )} />
                <h2 className="text-lg font-bold text-foreground">Maliyet Sağlığı</h2>
                <span className={cn("text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full",
                  summary.apiUsage.state === "NORMAL" ? "bg-emerald-500/10 text-emerald-400" :
                    summary.apiUsage.state === "WARNING" ? "bg-yellow-500/10 text-yellow-400" :
                      summary.apiUsage.state === "CACHE_ONLY" ? "bg-orange-500/10 text-orange-400" : "bg-red-500/10 text-red-400"
                )}>
                  {summary.apiUsage.state === "NORMAL" ? "Normal" :
                    summary.apiUsage.state === "WARNING" ? "Dikkat" :
                      summary.apiUsage.state === "CACHE_ONLY" ? "Kısıtlı Mod" : "Limit Doldu"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Google API Harcaması (Tahmini)</div>
                  <div className="text-2xl font-black text-foreground tabular-nums">
                    ${summary.apiUsage.spend.toFixed(2)}
                    <span className="text-sm text-muted-foreground font-normal ml-1">/ ${summary.apiUsage.limit.toFixed(2)}</span>
                  </div>

                  <div className="mt-3 w-full bg-muted/60 dark:bg-muted/40 rounded-full h-2 overflow-hidden">
                    <div
                      className={cn("h-full transition-all",
                        summary.apiUsage.state === "NORMAL" ? "bg-emerald-500" :
                          summary.apiUsage.state === "WARNING" ? "bg-yellow-500" :
                            summary.apiUsage.state === "CACHE_ONLY" ? "bg-orange-500" : "bg-red-500"
                      )}
                      style={{ width: `${Math.min(100, Math.max(2, (summary.apiUsage.usageRatio || 0) * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-2 text-sm text-muted-foreground">
                  <div className="flex justify-between">
                    <span>Limit Durumu:</span>
                    <span className="text-foreground font-bold">%{((summary.apiUsage.usageRatio || 0) * 100).toFixed(1)}</span>
                  </div>
                  {summary.apiUsage.state === "CACHE_ONLY" && (
                    <div className="text-orange-300 text-xs bg-orange-500/10 p-2 rounded-lg border border-orange-500/20">
                      Limitin %90'ına ulaştınız. Yeni Google aramaları durduruldu, sadece önbellekteki verilerle arama yapabilirsiniz.
                    </div>
                  )}
                  {summary.apiUsage.state === "BLOCKED" && (
                    <div className="text-red-300 text-xs bg-red-500/10 p-2 rounded-lg border border-red-500/20">
                      Aylık limitiniz doldu. Arama servisi bir sonraki aya kadar durduruldu.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-lg font-bold text-foreground">Planlar</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
              {(Object.entries(PLANS) as [SubscriptionTier, (typeof PLANS)["FREE"]][]).map(([key, nextPlan]) => {
                const isActive = key === tier;
                const isPopular = key === "PRO";

                return (
                  <div
                    key={key}
                    className={cn(
                      "relative flex flex-col p-6 rounded-2xl border transition-all",
                      isPopular
                        ? "bg-gradient-to-b from-primary/20 to-black/40 border-primary/50 shadow-2xl shadow-primary/10"
                        : "bg-muted/30 dark:bg-muted/20 border-border/40 dark:border-border/10 hover:border-border/60 dark:hover:border-border/20"
                    )}
                  >
                    {isPopular ? (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-primary to-purple-600 text-foreground text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider shadow-lg">
                        En Populer
                      </div>
                    ) : null}

                    <div className="mb-4">
                      <div className="text-xs font-black uppercase tracking-widest text-foreground/60 dark:text-foreground/65">{nextPlan.name}</div>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-3xl font-black text-foreground">{nextPlan.price}</span>
                        {nextPlan.price !== "$0" ? <span className="text-sm text-muted-foreground">/ay</span> : null}
                      </div>
                    </div>

                    <ul className="flex-1 space-y-3 mb-6 text-sm text-muted-foreground">
                      <li className="flex items-center gap-2">
                        <Zap className="w-4 h-4 text-yellow-400 shrink-0" />
                        <span className="font-bold text-foreground">{nextPlan.credits.toLocaleString()}</span> kredi / ay
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-foreground">{nextPlan.resultsPerSearch}</span> sonuc / arama
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        {nextPlan.maxHistoryDays} gun gecmis
                      </li>
                    </ul>

                    <button
                      onClick={() => handlePlan(key)}
                      disabled={isActive || commerceBusy !== null || key === "FREE" || billingLoading}
                      className={cn(
                        "w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2",
                        isActive
                          ? "bg-muted/30 dark:bg-muted/20 text-muted-foreground cursor-not-allowed"
                          : isPopular
                ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/25"
                : "bg-foreground text-background hover:bg-foreground/85"
                      )}
                    >
                      {commerceBusy === `plan:${key}` ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isActive ? (
                        "Mevcut Plan"
                      ) : key === "FREE" ? (
                        "Ucretsiz"
                      ) : (
                        "Plani Sec"
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-lg font-bold text-foreground">Tek Seferlik Kredi Yukle</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {TOPUP_PACKS.map((pack) => (
                <div key={pack.id} className="bg-muted/30 dark:bg-muted/20 border border-border/40 dark:border-border/10 rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <div className="text-foreground font-black">{pack.label}</div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-foreground/60 dark:text-foreground/65">Top-up</div>
                  </div>
                  <div className="mt-1 text-xs text-foreground/70 dark:text-foreground/70">{pack.credits.toLocaleString()} kredi ekler</div>

                  <button
                    onClick={() => handleTopup(pack.id)}
                    disabled={commerceBusy !== null || billingLoading}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 bg-foreground text-background hover:bg-foreground/85 font-bold text-sm py-3 rounded-xl transition-all disabled:opacity-60"
                  >
                    {commerceBusy === `topup:${pack.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Satin Al
                  </button>
                </div>
              ))}
            </div>
            <p className="text-xs text-foreground/60 dark:text-foreground/65">
              Stripe kredi paketleri icin <span className="font-mono">STRIPE_TOPUP_1000_PRICE_ID</span>,{" "}
              <span className="font-mono">STRIPE_TOPUP_5000_PRICE_ID</span>,{" "}
              <span className="font-mono">STRIPE_TOPUP_20000_PRICE_ID</span> env degiskenleri gerekir.
            </p>
          </div>
        </div>
      )}

      {activeTab === "api" && (
        <div className="space-y-6">
          {plan.features.apiAccess ? (
            <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6">
              <h2 className="text-lg font-bold text-foreground mb-4">Business API</h2>

              <div className="text-sm text-foreground/60">Endpoint: <span className="font-mono">POST /api/v1/search</span></div>
              <div className="text-sm text-foreground/60 mt-1">
                Durum:{" "}
                  <span className={cn("font-bold", apiStatus?.hasKey ? "text-emerald-700 dark:text-emerald-300" : "text-foreground/60")}>
                  {apiStatus?.hasKey ? "Aktif" : "Yok"}
                </span>
              </div>
              {apiStatus?.activeKey ? (
                <div className="mt-2 text-xs text-foreground/70 dark:text-foreground/70 space-y-1">
                  <div>
                    Fingerprint: <span className="font-mono text-foreground/80">***{apiStatus.activeKey.fingerprint}</span>
                  </div>
                  <div>
                    Scope: <span className="font-mono text-foreground/80">{apiStatus.activeKey.scopes.join(", ")}</span>
                  </div>
                  <div>
                    Rate: <span className="font-mono text-foreground/80">{apiStatus.activeKey.rateLimitPerMin}/dk</span>
                  </div>
                  <div>
                    Bitis: <span className="font-mono text-foreground/80">{formatDate(String(apiStatus.activeKey.expiresAt))}</span>
                  </div>
                </div>
              ) : null}

              <div className="mt-4 flex items-center gap-3">
                <button
                  onClick={handleGenerateApiKey}
                  disabled={commerceBusy !== null || billingLoading}
              className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
                >
                  {commerceBusy === "api:gen" ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  Yeni Anahtar
                </button>

                <button
                  onClick={handleRevokeApiKey}
                  disabled={commerceBusy !== null || !apiStatus?.hasKey || billingLoading}
                  className="inline-flex items-center gap-2 bg-muted/50 dark:bg-muted/30 hover:bg-muted dark:hover:bg-muted/50 border border-border/40 dark:border-border/10 text-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
                >
                  {commerceBusy === "api:revoke" ? <Loader2 className="w-4 h-4 animate-spin" /> : "Iptal Et"}
                </button>
              </div>

              {apiError ? <p className="text-sm text-red-400 mt-4">{apiError}</p> : null}
              {apiNotice ? <p className="text-sm text-emerald-400 mt-4">{apiNotice}</p> : null}

              {newApiKey ? (
                <div className="mt-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                  <div className="text-xs text-emerald-200 font-bold uppercase tracking-widest">
                    Yeni API Anahtariniz (sadece 1 kez gosterilir)
                  </div>
                  <div className="mt-2 font-mono text-sm text-foreground break-all">{newApiKey}</div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="bg-card border border-border/40 dark:border-border/10 rounded-2xl p-6">
              <h2 className="text-lg font-bold text-foreground mb-2">Business API</h2>
              <p className="text-sm text-foreground/70 dark:text-foreground/70 mb-4">API erisimi yalnizca Business planinda aktif.</p>
              <button
                onClick={() => setActiveTab("billing")}
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all"
              >
                Plani Yukselt
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
