"use client";

import { startTransition, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle,
  Coins,
  Key,
  ScrollText,
  Search,
  Shield,
} from "lucide-react";

import { ActivityDetailGrid } from "@/components/admin/ActivityDetailGrid";
import { AdminStepUpDialog } from "@/components/admin/AdminStepUpDialog";
import { useRemoteVersionSync } from "@/hooks/use-remote-version-sync";
import { formatUserRoleLabel, hasAdminCapability } from "@/lib/admin/access";
import {
  getAuditLogDetailItems,
  getCreditTransactionDetailItems,
  hasAdminRawData,
} from "@/lib/admin/activity-details";
import { getAdminMutationError, isAdminStepUpErrorCode } from "@/lib/admin/client-step-up";
import { adminMutationFetch, withAdminStepUp } from "@/lib/admin/client-fetch";
import { type AdminStepUpPayload } from "@/lib/admin/mutation-security";
import { redirectForAdminSyncError } from "@/lib/panel-sync";
import { formatCreditTransactionType } from "@/lib/billing/credit-transaction-types";

type Props = {
  user: any;
  transactions: any[];
  searchHistory: any[];
  apiKeys: any[];
  auditLogs: any[];
  adminRole: string;
};

type Tab = "profile" | "credits" | "searches" | "apikeys" | "audit";

type StepUpChallenge = {
  title: string;
  description: string;
  execute: (stepUp: AdminStepUpPayload) => Promise<void>;
};

export function UserDetailClient({ user, transactions, searchHistory, apiKeys, auditLogs, adminRole }: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("profile");
  const [loading, setLoading] = useState(false);
  const [creditAmount, setCreditAmount] = useState("");
  const [creditReason, setCreditReason] = useState("");
  const [banReason, setBanReason] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isUpdatingTier, setIsUpdatingTier] = useState(false);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [stepUpChallenge, setStepUpChallenge] = useState<StepUpChallenge | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const canManageCredits = hasAdminCapability(adminRole, "manage_user_credits");
  const canManageStatus = hasAdminCapability(adminRole, "manage_user_status");
  const canManageTiers = hasAdminCapability(adminRole, "manage_user_tiers");
  const canRevokeApiKeys = hasAdminCapability(adminRole, "manage_user_api_keys");
  const canManageImpersonation = hasAdminCapability(adminRole, "manage_user_impersonation");

  useRemoteVersionSync({
    endpoint: `/api/admin/users/${user.id}/sync`,
    onVersionChange: () => {
      startTransition(() => {
        router.refresh();
      });
    },
    onErrorStatus: ({ status, code }) => {
      if (status === 404) {
        window.location.href = "/admin/users";
        return;
      }

      redirectForAdminSyncError(status, code);
    },
  });

  const tabs: { id: Tab; label: string; icon: typeof Shield }[] = [
    { id: "profile", label: "Profil", icon: Shield },
    { id: "credits", label: "Krediler", icon: Coins },
    { id: "searches", label: "Aramalar", icon: Search },
    { id: "apikeys", label: "API Keys", icon: Key },
    { id: "audit", label: "Audit Log", icon: ScrollText },
  ];

  const openStepUp = useCallback((challenge: StepUpChallenge) => {
    setStepUpError(null);
    setStepUpChallenge(challenge);
  }, []);

  const closeStepUp = useCallback(() => {
    setStepUpBusy(false);
    setStepUpError(null);
    setStepUpChallenge(null);
  }, []);

  const submitStepUp = useCallback(
    async (stepUp: AdminStepUpPayload) => {
      if (!stepUpChallenge) return;

      setStepUpBusy(true);
      await stepUpChallenge.execute(stepUp);
      setStepUpBusy(false);
    },
    [stepUpChallenge]
  );

  const handleCreditAdjust = useCallback(() => {
    const amount = parseInt(creditAmount, 10);
    if (!amount || !creditReason.trim()) {
      setMessage({ type: "error", text: "Miktar ve sebep giriniz." });
      return;
    }

    openStepUp({
      title: "Kredi Degisimi",
      description:
        "Kredi degistirme kritik bir islemdir. Devam etmeden once sifreniz veya TOTP kodunuz ile kendinizi yeniden dogrulayin.",
      execute: async (stepUp) => {
        setLoading(true);
        setMessage(null);

        try {
          const res = await adminMutationFetch(`/api/admin/users/${user.id}/credits`, {
            method: "POST",
            json: withAdminStepUp(
              {
                amount,
                reason: creditReason,
              },
              stepUp
            ),
          });
          const data = await res.json();

          if (res.ok) {
            setMessage({ type: "success", text: `Bakiye guncellendi: ${data.previousCredits} -> ${data.newCredits}` });
            setCreditAmount("");
            setCreditReason("");
            closeStepUp();
            router.refresh();
          } else if (isAdminStepUpErrorCode(data.code)) {
            setStepUpError(getAdminMutationError(data, "Step-up dogrulamasi basarisiz."));
          } else {
            closeStepUp();
            setMessage({ type: "error", text: getAdminMutationError(data, "Hata olustu.") });
          }
        } catch {
          closeStepUp();
          setMessage({ type: "error", text: "Baglanti hatasi." });
        } finally {
          setLoading(false);
        }
      },
    });
  }, [closeStepUp, creditAmount, creditReason, openStepUp, router, user.id]);

  const handleBan = useCallback(() => {
    if (!banReason.trim()) {
      setMessage({ type: "error", text: "Ban sebebi giriniz." });
      return;
    }

    if (!confirm(`${user.email} kullanicisini yasaklamak istediginize emin misiniz?`)) return;

    openStepUp({
      title: "Kullanici Yasakla",
      description:
        "Ban islemi kritik bir mutasyondur. Devam etmeden once sifreniz veya TOTP kodunuz ile kendinizi yeniden dogrulayin.",
      execute: async (stepUp) => {
        setLoading(true);
        setMessage(null);

        try {
          const res = await adminMutationFetch(`/api/admin/users/${user.id}/ban`, {
            method: "POST",
            json: withAdminStepUp(
              {
                reason: banReason,
              },
              stepUp
            ),
          });
          const data = await res.json();

          if (res.ok) {
            setMessage({ type: "success", text: "Kullanici yasaklandi." });
            setBanReason("");
            closeStepUp();
            router.refresh();
          } else if (isAdminStepUpErrorCode(data.code)) {
            setStepUpError(getAdminMutationError(data, "Step-up dogrulamasi basarisiz."));
          } else {
            closeStepUp();
            setMessage({ type: "error", text: getAdminMutationError(data, "Hata olustu.") });
          }
        } catch {
          closeStepUp();
          setMessage({ type: "error", text: "Baglanti hatasi." });
        } finally {
          setLoading(false);
        }
      },
    });
  }, [banReason, closeStepUp, openStepUp, router, user.email, user.id]);

  const handleUnban = useCallback(() => {
    if (!confirm(`${user.email} kullanicisinin yasagini kaldirmak istediginize emin misiniz?`)) return;

    openStepUp({
      title: "Yasagi Kaldir",
      description:
        "Ban durumunu degistirmek kritik bir mutasyondur. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin.",
      execute: async (stepUp) => {
        setLoading(true);
        setMessage(null);

        try {
          const res = await adminMutationFetch(`/api/admin/users/${user.id}/ban`, {
            method: "DELETE",
            json: withAdminStepUp(undefined, stepUp),
          });
          const data = await res.json();

          if (res.ok) {
            setMessage({ type: "success", text: "Yasak kaldirildi." });
            closeStepUp();
            router.refresh();
          } else if (isAdminStepUpErrorCode(data.code)) {
            setStepUpError(getAdminMutationError(data, "Step-up dogrulamasi basarisiz."));
          } else {
            closeStepUp();
            setMessage({ type: "error", text: getAdminMutationError(data, "Hata olustu.") });
          }
        } catch {
          closeStepUp();
          setMessage({ type: "error", text: "Baglanti hatasi." });
        } finally {
          setLoading(false);
        }
      },
    });
  }, [closeStepUp, openStepUp, router, user.email, user.id]);

  const handleTierChange = useCallback(
    async (newTier: string) => {
      if (!confirm(`${user.email} kullanicisinin paketini ${newTier} olarak degistirmek istediginize emin misiniz?`)) {
        return;
      }

      openStepUp({
        title: "Paket Degisimi",
        description:
          "Paket degistirme kritik bir islemdir. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin.",
        execute: async (stepUp) => {
          setIsUpdatingTier(true);
          setMessage(null);

          try {
            const res = await adminMutationFetch(`/api/admin/users/${user.id}/tier`, {
              method: "POST",
              json: withAdminStepUp({ tier: newTier }, stepUp),
            });
            const data = await res.json();

            if (res.ok) {
              setMessage({ type: "success", text: `Abonelik paketi ${newTier} yapildi.` });
              closeStepUp();
              router.refresh();
            } else if (isAdminStepUpErrorCode(data.code)) {
              setStepUpError(getAdminMutationError(data, "Step-up dogrulamasi basarisiz."));
            } else {
              closeStepUp();
              setMessage({ type: "error", text: getAdminMutationError(data, "Hata olustu.") });
            }
          } catch {
            closeStepUp();
            setMessage({ type: "error", text: "Baglanti hatasi." });
          } finally {
            setIsUpdatingTier(false);
          }
        },
      });
    },
    [closeStepUp, openStepUp, router, user.email, user.id]
  );

  const handleRevokeApiKey = useCallback(
    async (keyId: string, fingerprint: string) => {
      if (!confirm(`${user.email} kullanicisinin zakrom_***${fingerprint} anahtarini iptal etmek istediginize emin misiniz?`)) {
        return;
      }

      setLoading(true);
      setMessage(null);

      try {
        const res = await adminMutationFetch(`/api/admin/users/${user.id}/apikeys/${keyId}`, {
          method: "DELETE",
        });
        const data = await res.json();

        if (res.ok) {
          setMessage({ type: "success", text: "API Key iptal edildi." });
          router.refresh();
        } else {
          setMessage({ type: "error", text: data.error || "Hata olustu." });
        }
      } catch {
        setMessage({ type: "error", text: "Baglanti hatasi." });
      } finally {
        setLoading(false);
      }
    },
    [router, user.email, user.id]
  );

  const handleImpersonate = useCallback(() => {
    if (!confirm(`${user.email} kullanicisina gecmek istediginize emin misiniz?`)) return;

    openStepUp({
      title: "Impersonation Baslat",
      description:
        "Impersonation baslatma kritik bir mutasyondur. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin.",
      execute: async (stepUp) => {
        setIsImpersonating(true);
        setMessage(null);

        try {
          const res = await adminMutationFetch(`/api/admin/users/${user.id}/impersonate`, {
            method: "POST",
            json: withAdminStepUp(undefined, stepUp),
          });
          const data = await res.json();

          if (res.ok) {
            closeStepUp();
            window.location.href = data.redirectUrl;
          } else if (isAdminStepUpErrorCode(data.code)) {
            setIsImpersonating(false);
            setStepUpError(getAdminMutationError(data, "Step-up dogrulamasi basarisiz."));
          } else {
            closeStepUp();
            setMessage({ type: "error", text: getAdminMutationError(data, "Hata olustu.") });
            setIsImpersonating(false);
          }
        } catch {
          closeStepUp();
          setMessage({ type: "error", text: "Baglanti hatasi." });
          setIsImpersonating(false);
        }
      },
    });
  }, [closeStepUp, openStepUp, user.email, user.id]);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/admin/users" className="rounded-xl p-2 transition-colors hover:bg-foreground/5">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black">{user.name || user.email || "Bilinmeyen"}</h1>
            {user.banned && (
              <span className="flex items-center gap-1 rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-bold text-red-500">
                <Ban className="h-3 w-3" /> YASAKLI
              </span>
            )}
            <span className="rounded-full bg-foreground/5 px-2 py-0.5 text-xs font-bold">
              {formatUserRoleLabel(user.role)}
            </span>
          </div>
          <p className="text-sm text-foreground/50">{user.email}</p>
        </div>
      </div>

      {message && (
        <div
          className={`rounded-xl p-3 text-sm font-semibold ${
            message.type === "success" ? "bg-green-500/10 text-green-600" : "bg-red-500/10 text-red-600"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="flex gap-1 rounded-2xl bg-foreground/5 p-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
              activeTab === tab.id
                ? "bg-white text-foreground shadow-sm dark:bg-white/10"
                : "text-foreground/50 hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-border/40 bg-white p-6 dark:border-border/10 dark:bg-white/5">
        {activeTab === "profile" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              <InfoField label="ID" value={user.id} mono />
              <InfoField label="E-posta" value={user.email} />
              <InfoField label="Isim" value={user.name} />
              <InfoField label="Rol" value={formatUserRoleLabel(user.role)} />

              <div>
                <p className="mb-0.5 text-xs font-semibold text-foreground/50">Paket</p>
                {canManageTiers ? (
                  <select
                    value={user.subscriptionTier}
                    disabled={isUpdatingTier}
                    onChange={(event) => handleTierChange(event.target.value)}
                    className="w-full rounded border border-border/20 bg-foreground/5 px-2 py-1 text-sm font-semibold xs:w-auto"
                  >
                    <option value="FREE">FREE</option>
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="BUSINESS">BUSINESS</option>
                  </select>
                ) : (
                  <p className="truncate text-sm font-semibold">{user.subscriptionTier}</p>
                )}
              </div>

              <InfoField label="Kredi" value={user.credits} />
              <InfoField label="2FA TOTP" value={user.twoFactorTotpEnabled ? "Aktif" : "Kapali"} />
              <InfoField label="2FA Email" value={user.twoFactorEmailEnabled ? "Aktif" : "Kapali"} />
              <InfoField label="Stripe Customer" value={user.stripeCustomerId || "-"} mono />
              <InfoField label="Stripe Subscription" value={user.stripeSubscriptionId || "-"} mono />
              <InfoField
                label="Abonelik Donemi Sonu"
                value={user.stripeCurrentPeriodEnd ? new Date(user.stripeCurrentPeriodEnd).toLocaleString("tr-TR") : "-"}
              />
              <InfoField
                label="Son Giris"
                value={user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString("tr-TR") : "-"}
              />
              <InfoField label="Son Giris IP" value={user.lastLoginIp || "-"} mono />
              <InfoField label="Kayit Tarihi" value={new Date(user.createdAt).toLocaleString("tr-TR")} />
            </div>

            {user.banned && user.bannedReason && (
              <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
                <p className="mb-1 text-sm font-bold text-red-500">Ban Sebebi</p>
                <p className="text-sm">{user.bannedReason}</p>
                <p className="mt-1 text-xs text-foreground/40">
                  {user.bannedAt && new Date(user.bannedAt).toLocaleString("tr-TR")}
                </p>
              </div>
            )}

            {(canManageStatus || canManageImpersonation) && (
              <div className="space-y-4 border-t border-border/20 pt-6">
                <h3 className="text-base font-bold text-foreground/70">Islemler</h3>

                {canManageStatus && (
                  <>
                    {user.banned ? (
                      <button
                        onClick={handleUnban}
                        disabled={loading}
                        className="rounded-xl bg-green-500/10 px-4 py-2 text-sm font-bold text-green-600 transition-colors hover:bg-green-500/20 disabled:opacity-50"
                      >
                        <CheckCircle className="mr-2 inline h-4 w-4" />
                        Yasagi Kaldir
                      </button>
                    ) : (
                      <div className="flex items-end gap-3">
                        <div className="max-w-sm flex-1">
                          <label className="mb-1 block text-xs font-semibold text-foreground/50">Ban Sebebi</label>
                          <input
                            type="text"
                            value={banReason}
                            onChange={(event) => setBanReason(event.target.value)}
                            placeholder="Sebebi giriniz..."
                            className="w-full rounded-xl border border-border/40 bg-foreground/5 px-3 py-2 text-sm"
                          />
                        </div>
                        <button
                          onClick={handleBan}
                          disabled={loading || !banReason.trim()}
                          className="rounded-xl bg-red-500/10 px-4 py-2 text-sm font-bold text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                        >
                          <Ban className="mr-2 inline h-4 w-4" />
                          Yasakla
                        </button>
                      </div>
                    )}
                  </>
                )}

                {canManageImpersonation && !user.banned && (
                  <button
                    onClick={handleImpersonate}
                    disabled={isImpersonating}
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-2 text-sm font-bold text-amber-600 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    {isImpersonating ? "Hazirlaniyor..." : "Impersonation Baslat"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "credits" && (
          <div className="space-y-6">
            {canManageCredits && (
              <div className="space-y-3 rounded-xl border border-border/20 bg-foreground/[0.02] p-4">
                <h3 className="text-sm font-bold">Bakiye Duzenle</h3>
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-foreground/50">Miktar</label>
                    <input
                      type="number"
                      value={creditAmount}
                      onChange={(event) => setCreditAmount(event.target.value)}
                      placeholder="+100 veya -50"
                      className="w-32 rounded-xl border border-border/40 bg-white px-3 py-2 text-sm dark:bg-white/5"
                    />
                  </div>
                  <div className="min-w-[200px] flex-1">
                    <label className="mb-1 block text-xs font-semibold text-foreground/50">Sebep</label>
                    <input
                      type="text"
                      value={creditReason}
                      onChange={(event) => setCreditReason(event.target.value)}
                      placeholder="Sebebi giriniz..."
                      className="w-full rounded-xl border border-border/40 bg-white px-3 py-2 text-sm dark:bg-white/5"
                    />
                  </div>
                  <button
                    onClick={handleCreditAdjust}
                    disabled={loading}
                    className="rounded-xl bg-red-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-50"
                  >
                    Uygula
                  </button>
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-3 text-sm font-bold">Kredi Gecmisi</h3>
              <div className="space-y-2">
                {transactions.map((transaction: any) => {
                  const detailItems = getCreditTransactionDetailItems(transaction);
                  const hasDetails = detailItems.length > 0 || hasAdminRawData(transaction.metadata);

                  return (
                    <details
                      key={transaction.id}
                      className="rounded-2xl border border-border/20 bg-foreground/[0.02] p-4"
                    >
                      <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{formatCreditTransactionType(transaction.type)}</p>
                          <p className="text-xs text-foreground/40">{transaction.description || "-"}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`text-sm font-bold ${transaction.amount >= 0 ? "text-green-500" : "text-red-500"}`}>
                            {transaction.amount >= 0 ? "+" : ""}
                            {transaction.amount}
                          </p>
                          <p className="text-xs text-foreground/30">
                            {new Date(transaction.createdAt).toLocaleString("tr-TR")}
                          </p>
                        </div>
                      </summary>

                      {hasDetails ? (
                        <div className="mt-4 border-t border-border/20 pt-4">
                          <ActivityDetailGrid items={detailItems} rawData={transaction.metadata} rawLabel="Transaction metadata" />
                        </div>
                      ) : null}
                    </details>
                  );
                })}
                {transactions.length === 0 && (
                  <p className="py-4 text-center text-sm text-foreground/40">Kredi hareketi yok.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "searches" && (
          <div className="space-y-2">
            {searchHistory.map((search: any) => (
              <div key={search.id} className="flex items-center justify-between border-b border-border/10 py-2">
                <div>
                  <p className="text-sm font-semibold">{search.city}</p>
                  <p className="text-xs text-foreground/40">{search.keyword}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold">{search.resultCount} sonuc</p>
                  <p className="text-xs text-foreground/30">{new Date(search.createdAt).toLocaleString("tr-TR")}</p>
                </div>
              </div>
            ))}
            {searchHistory.length === 0 && (
              <p className="py-4 text-center text-sm text-foreground/40">Arama gecmisi yok.</p>
            )}
          </div>
        )}

        {activeTab === "apikeys" && (
          <div className="space-y-2">
            {apiKeys.map((apiKey: any) => (
              <div key={apiKey.id} className="flex items-center justify-between border-b border-border/10 py-3">
                <div>
                  <p className="font-mono text-sm font-bold">zakrom_***{apiKey.fingerprint}</p>
                  <p className="text-xs text-foreground/40">
                    {apiKey.scopes.join(", ")} · {apiKey.rateLimitPerMin} req/min
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 text-right">
                  {apiKey.revokedAt ? (
                    <span className="text-xs font-bold text-red-500">Iptal Edildi</span>
                  ) : new Date(apiKey.expiresAt) < new Date() ? (
                    <span className="text-xs font-bold text-orange-500">Suresi Dolmus</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      {canRevokeApiKeys && (
                        <button
                          onClick={() => handleRevokeApiKey(apiKey.id, apiKey.fingerprint)}
                          disabled={loading}
                          className="rounded bg-red-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-red-600 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                        >
                          Iptal Et
                        </button>
                      )}
                      <span className="text-xs font-bold text-green-500">Aktif</span>
                    </div>
                  )}
                  <p className="text-xs text-foreground/30">
                    Son kullanim: {apiKey.lastUsedAt ? new Date(apiKey.lastUsedAt).toLocaleDateString("tr-TR") : "-"}
                  </p>
                </div>
              </div>
            ))}
            {apiKeys.length === 0 && (
              <p className="py-4 text-center text-sm text-foreground/40">API key bulunamadi.</p>
            )}
          </div>
        )}

        {activeTab === "audit" && (
          <div className="space-y-2">
            {auditLogs.map((auditLog: any) => {
              const detailItems = getAuditLogDetailItems(auditLog);
              const rawData = mergeAuditRawData(auditLog.metadata, auditLog.diff);
              const hasDetails = detailItems.length > 0 || hasAdminRawData(rawData);
              const involvement =
                auditLog.actorUserId === user.id ? "Kullanici aksiyonu" : "Kullaniciyi hedefleyen olay";

              return (
                <details
                  key={auditLog.id}
                  className="rounded-2xl border border-border/20 bg-foreground/[0.02] p-4"
                >
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{auditLog.action}</p>
                      <p className="text-xs text-foreground/40">
                        {involvement}
                        {auditLog.route ? ` · ${auditLog.route}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs text-foreground/40">{auditLog.ip || "-"}</p>
                      <p className="text-xs text-foreground/30">{new Date(auditLog.createdAt).toLocaleString("tr-TR")}</p>
                    </div>
                  </summary>

                  {hasDetails ? (
                    <div className="mt-4 border-t border-border/20 pt-4">
                      <ActivityDetailGrid items={detailItems} rawData={rawData} rawLabel="Audit payload" />
                    </div>
                  ) : null}
                </details>
              );
            })}
            {auditLogs.length === 0 && <p className="py-4 text-center text-sm text-foreground/40">Audit log kaydi yok.</p>}
          </div>
        )}
      </div>

      <AdminStepUpDialog
        open={stepUpChallenge !== null}
        busy={stepUpBusy}
        error={stepUpError}
        title={stepUpChallenge?.title || "Step-Up Auth"}
        description={stepUpChallenge?.description || "Kritik islem icin dogrulama gerekiyor."}
        onCancel={closeStepUp}
        onSubmit={submitStepUp}
      />
    </div>
  );
}

function InfoField({ label, value, mono }: { label: string; value: any; mono?: boolean }) {
  return (
    <div>
      <p className="mb-0.5 text-xs font-semibold text-foreground/50">{label}</p>
      <p className={`truncate text-sm font-semibold ${mono ? "font-mono text-xs" : ""}`}>{value ?? "-"}</p>
    </div>
  );
}

function mergeAuditRawData(metadata: unknown, diff: unknown) {
  const hasMetadata =
    metadata !== null &&
    metadata !== undefined &&
    (!(typeof metadata === "object" && !Array.isArray(metadata)) || Object.keys(metadata as Record<string, unknown>).length > 0);
  const hasDiff =
    diff !== null &&
    diff !== undefined &&
    (!(typeof diff === "object" && !Array.isArray(diff)) || Object.keys(diff as Record<string, unknown>).length > 0);

  if (hasMetadata && hasDiff) {
    return { metadata, diff };
  }
  if (hasMetadata) return metadata;
  if (hasDiff) return diff;
  return null;
}
