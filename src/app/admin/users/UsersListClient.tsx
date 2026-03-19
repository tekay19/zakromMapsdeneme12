"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";

import {
  ADMIN_DEFAULT_CREDITS_BY_TIER,
  ADMIN_SUBSCRIPTION_TIER_LABELS,
  ADMIN_SUBSCRIPTION_TIERS,
  type AdminSubscriptionTier,
} from "@/lib/admin/constants";
import { AdminStepUpDialog } from "@/components/admin/AdminStepUpDialog";
import { useRemoteVersionSync } from "@/hooks/use-remote-version-sync";
import { formatUserRoleLabel, hasAdminCapability, isPrivilegedManagedRole } from "@/lib/admin/access";
import { getAdminMutationError, isAdminStepUpErrorCode } from "@/lib/admin/client-step-up";
import { adminMutationFetch, withAdminStepUp } from "@/lib/admin/client-fetch";
import { type AdminStepUpPayload } from "@/lib/admin/mutation-security";
import { redirectForAdminSyncError } from "@/lib/panel-sync";

type User = {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  credits: number;
  subscriptionTier: string;
  banned: boolean;
  bannedReason: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  twoFactorTotpEnabled: boolean;
  _count: {
    apiKeys: number;
    searchHistory: number;
  };
};

type Props = {
  users: User[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  filters: { search: string; tier: string; banned: string };
  adminRole: string;
  currentAdminId: string;
};

type FlashMessage = {
  type: "success" | "error";
  text: string;
};

type CreateUserFormState = {
  name: string;
  email: string;
  password: string;
  subscriptionTier: AdminSubscriptionTier;
};

type PendingTierChange = {
  user: User;
  nextTier: string;
};

const initialCreateForm: CreateUserFormState = {
  name: "",
  email: "",
  password: "",
  subscriptionTier: "FREE",
};

const tierColors: Record<string, string> = {
  FREE: "bg-zinc-800 text-zinc-300 ring-1 ring-inset ring-zinc-500/10",
  STARTER: "bg-blue-500/10 text-blue-400 ring-1 ring-inset ring-blue-500/20",
  PRO: "bg-purple-500/10 text-purple-400 ring-1 ring-inset ring-purple-500/20",
  BUSINESS: "bg-amber-500/10 text-amber-400 ring-1 ring-inset ring-amber-500/20",
};

const roleIcons: Record<string, typeof Crown | null> = {
  USER: null,
  SUPER_ADMIN: Crown,
};

export function UsersListClient({
  users,
  pagination,
  filters,
  adminRole,
  currentAdminId,
}: Props) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(filters.search);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<FlashMessage | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [activeActionKey, setActiveActionKey] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState<CreateUserFormState>(initialCreateForm);
  const [pendingTierChange, setPendingTierChange] = useState<PendingTierChange | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const canCreateUsers = hasAdminCapability(adminRole, "manage_users");
  const canManageUserTiers = hasAdminCapability(adminRole, "manage_user_tiers");
  const canDeleteUsers = hasAdminCapability(adminRole, "delete_users");
  const selectedPlanCredits = useMemo(
    () => ADMIN_DEFAULT_CREDITS_BY_TIER[createForm.subscriptionTier],
    [createForm.subscriptionTier]
  );

  useRemoteVersionSync({
    endpoint: "/api/admin/users/sync",
    onVersionChange: () => {
      startTransition(() => {
        router.refresh();
      });
    },
    onErrorStatus: ({ status, code }) => {
      redirectForAdminSyncError(status, code);
    },
  });

  const updateFilters = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams();
      const current = { search: filters.search, tier: filters.tier, banned: filters.banned, page: "1" };
      const merged = { ...current, ...updates };

      for (const [key, val] of Object.entries(merged)) {
        if (val) params.set(key, val);
      }

      startTransition(() => {
        router.push(`/admin/users?${params.toString()}`);
      });
    },
    [filters, router]
  );

  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      updateFilters({ search: searchInput, page: "1" });
    },
    [searchInput, updateFilters]
  );

  const handleCreateUser = useCallback(async () => {
    if (!canCreateUsers) return;

    setIsCreating(true);
    setMessage(null);

    try {
      const res = await adminMutationFetch("/api/admin/users", {
        method: "POST",
        json: createForm,
      });
      const data = await res.json();

      if (!res.ok) {
        setMessage({ type: "error", text: data.error || "Kullanici olusturulamadi." });
        return;
      }

      setMessage({ type: "success", text: `${data.user.email} kullanicisi olusturuldu.` });
      setCreateForm(initialCreateForm);
      setIsCreateOpen(false);
      router.refresh();
    } catch {
      setMessage({ type: "error", text: "Baglanti hatasi." });
    } finally {
      setIsCreating(false);
    }
  }, [canCreateUsers, createForm, router]);

  const handleTierChange = useCallback(
    async (user: User, nextTier: string) => {
      if (!canManageUserTiers || user.subscriptionTier === nextTier) return;
      if (!confirm(`${user.email || "Bu kullanici"} icin paket ${nextTier} olarak guncellensin mi?`)) {
        router.refresh();
        return;
      }

      setMessage(null);
      setStepUpError(null);
      setPendingTierChange({ user, nextTier });
    },
    [canManageUserTiers, router]
  );

  const submitTierChange = useCallback(
    async (stepUp: AdminStepUpPayload) => {
      if (!pendingTierChange) return;

      const { user, nextTier } = pendingTierChange;
      const actionKey = `tier:${user.id}`;
      setStepUpBusy(true);
      setActiveActionKey(actionKey);
      setMessage(null);

      try {
        const res = await adminMutationFetch(`/api/admin/users/${user.id}/tier`, {
          method: "POST",
          json: withAdminStepUp({ tier: nextTier }, stepUp),
        });
        const data = await res.json().catch(() => null);

        if (!res.ok) {
          const nextError = getAdminMutationError(data, "Paket guncellenemedi.");
          if (isAdminStepUpErrorCode(data?.code)) {
            setStepUpError(nextError);
            return;
          }

          setPendingTierChange(null);
          setMessage({ type: "error", text: nextError });
          return;
        }

        setPendingTierChange(null);
        setStepUpError(null);
        setMessage({ type: "success", text: `${user.email || "Kullanici"} paketi ${nextTier} yapildi.` });
        router.refresh();
      } catch {
        setPendingTierChange(null);
        setMessage({ type: "error", text: "Baglanti hatasi." });
      } finally {
        setStepUpBusy(false);
        setActiveActionKey(null);
      }
    },
    [pendingTierChange, router]
  );

  const handleDeleteUser = useCallback(
    async (user: User) => {
      if (!canDeleteUsers) return;
      if (!confirm(`${user.email || "Bu kullanici"} kalici olarak silinsin mi? Bu islem geri alinamaz.`)) {
        return;
      }

      const actionKey = `delete:${user.id}`;
      setActiveActionKey(actionKey);
      setMessage(null);

      try {
        const res = await adminMutationFetch(`/api/admin/users/${user.id}`, { method: "DELETE" });
        const data = await res.json();
        if (!res.ok) {
          setMessage({ type: "error", text: data.error || "Kullanici silinemedi." });
          return;
        }

        setMessage({ type: "success", text: `${user.email || "Kullanici"} silindi.` });
        router.refresh();
      } catch {
        setMessage({ type: "error", text: "Baglanti hatasi." });
      } finally {
        setActiveActionKey(null);
      }
    },
    [canDeleteUsers, router]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="bg-gradient-to-r from-white to-zinc-500 bg-clip-text text-4xl font-black tracking-tighter text-transparent">
            Kullanicilar
          </h1>
          <p className="mt-1 font-medium text-zinc-400" suppressHydrationWarning>
            {pagination.total.toLocaleString("tr-TR")} kayitli kullanici
          </p>
        </div>

        {canCreateUsers && (
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-2 rounded-2xl bg-red-500 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-600"
          >
            <Plus className="h-4 w-4" />
            Yeni Kullanici
          </button>
        )}
      </div>

      {message && (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
            message.type === "success"
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
              : "border-red-500/20 bg-red-500/10 text-red-300"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 rounded-3xl border border-zinc-800/60 bg-zinc-900/30 p-4 shadow-sm backdrop-blur-xl">
        <form onSubmit={handleSearch} className="min-w-[280px] flex-1">
          <div className="group relative">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 transition-colors group-focus-within:text-red-500" />
            <input
              type="text"
              placeholder="Kullanici veya e-posta ara..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full rounded-2xl border border-zinc-800/80 bg-zinc-950/50 py-3 pl-11 pr-4 text-sm font-medium placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-500/30"
            />
          </div>
        </form>

        <select
          value={filters.tier}
          onChange={(e) => updateFilters({ tier: e.target.value, page: "1" })}
          className="cursor-pointer appearance-none rounded-2xl border border-zinc-800/80 bg-zinc-950/50 px-4 py-3 pr-10 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-red-500/30"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke-width='2' stroke='currentColor'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='M19.5 8.25l-7.5 7.5-7.5-7.5' /%3E%3C/svg%3E\")",
            backgroundPosition: "right 1rem center",
            backgroundRepeat: "no-repeat",
            backgroundSize: "1em",
          }}
        >
          <option value="">Tum Paketler</option>
          {ADMIN_SUBSCRIPTION_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {ADMIN_SUBSCRIPTION_TIER_LABELS[tier]}
            </option>
          ))}
        </select>

        <select
          value={filters.banned}
          onChange={(e) => updateFilters({ banned: e.target.value, page: "1" })}
          className="cursor-pointer appearance-none rounded-2xl border border-zinc-800/80 bg-zinc-950/50 px-4 py-3 pr-10 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-red-500/30"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke-width='2' stroke='currentColor'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='M19.5 8.25l-7.5 7.5-7.5-7.5' /%3E%3C/svg%3E\")",
            backgroundPosition: "right 1rem center",
            backgroundRepeat: "no-repeat",
            backgroundSize: "1em",
          }}
        >
          <option value="">Tum Durumlar</option>
          <option value="false">Aktif</option>
          <option value="true">Yasakli</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-3xl border border-zinc-800/60 bg-zinc-900/40 shadow-sm backdrop-blur-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800/80 bg-zinc-800/20">
                <th className="p-5 text-left font-bold text-zinc-400">Kullanici</th>
                <th className="p-5 text-left font-bold text-zinc-400">Rol</th>
                <th className="p-5 text-left font-bold text-zinc-400">Paket</th>
                <th className="p-5 text-right font-bold text-zinc-400">Kredi</th>
                <th className="p-5 text-right font-bold text-zinc-400">Aramalar</th>
                <th className="p-5 text-left font-bold text-zinc-400">Durum</th>
                <th className="p-5 text-left font-bold text-zinc-400">Kayit</th>
                <th className="p-5 text-right font-bold text-zinc-400">Aksiyonlar</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => {
                const RoleIcon = roleIcons[user.role];
                const isTierBusy = activeActionKey === `tier:${user.id}`;
                const isDeleteBusy = activeActionKey === `delete:${user.id}`;
                const isSelf = user.id === currentAdminId;
                const isPrivilegedUser = isPrivilegedManagedRole(user.role);
                const deleteDisabled = isDeleteBusy || !canDeleteUsers || isPrivilegedUser || isSelf;

                return (
                  <tr
                    key={user.id}
                    className="cursor-pointer border-b border-zinc-800/80 last:border-0 transition-colors hover:bg-zinc-800/40"
                    onClick={() => router.push(`/admin/users/${user.id}`)}
                  >
                    <td className="p-5">
                      <div>
                        <p className="font-bold text-zinc-100">{user.name || "-"}</p>
                        <p className="mt-0.5 text-xs font-medium text-zinc-400">{user.email || "-"}</p>
                      </div>
                    </td>
                    <td className="p-5">
                      <div className="flex items-center gap-1.5">
                        {RoleIcon && <RoleIcon className="h-4 w-4 text-red-500" />}
                        <span className="text-xs font-black text-zinc-300">{formatUserRoleLabel(user.role)}</span>
                      </div>
                    </td>
                    <td className="p-5">
                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        <select
                          value={user.subscriptionTier}
                          disabled={!canManageUserTiers || isTierBusy}
                          onChange={(e) => handleTierChange(user, e.target.value)}
                          className={`rounded-full px-3 py-1.5 text-[11px] font-black uppercase tracking-wider ${tierColors[user.subscriptionTier] || tierColors.FREE} disabled:opacity-60`}
                        >
                          {ADMIN_SUBSCRIPTION_TIERS.map((tier) => (
                            <option key={tier} value={tier}>
                              {tier}
                            </option>
                          ))}
                        </select>
                        {isTierBusy && <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />}
                      </div>
                    </td>
                    <td className="p-5 text-right font-black tabular-nums">
                      <span className={user.credits === 0 ? "text-zinc-600" : "text-zinc-100"} suppressHydrationWarning>
                        {user.credits.toLocaleString("tr-TR")}
                      </span>
                    </td>
                    <td className="p-5 text-right font-bold tabular-nums text-zinc-400">{user._count.searchHistory}</td>
                    <td className="p-5">
                      {user.banned ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-red-400 ring-1 ring-inset ring-red-500/20">
                          <Ban className="h-3 w-3" />
                          Yasakli
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-400 ring-1 ring-inset ring-emerald-500/20">
                          <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                          Aktif
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap p-5 text-xs font-medium text-zinc-400">
                      {new Date(user.createdAt).toLocaleDateString("tr-TR")}
                    </td>
                    <td className="p-5">
                      <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => router.push(`/admin/users/${user.id}`)}
                          className="inline-flex items-center gap-1 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-xs font-bold text-zinc-200 transition-colors hover:bg-zinc-800/80"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Detay
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(user)}
                          disabled={deleteDisabled}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                          title={
                            isPrivilegedUser
                              ? "Super Admin hesaplari panelden silinemez."
                              : isSelf
                                ? "Kendi hesabinizi silemezsiniz."
                                : undefined
                          }
                        >
                          {isDeleteBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                          Sil
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-foreground/40">
                    Kullanici bulunamadi.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-3xl border border-zinc-800/60 bg-zinc-900/40 p-4 backdrop-blur-xl">
          <p className="px-4 text-sm font-bold text-zinc-400">
            Sayfa <span className="text-zinc-100">{pagination.page}</span> / {pagination.totalPages}
          </p>
          <div className="flex gap-2 pr-2">
            <button
              disabled={pagination.page <= 1 || isPending}
              onClick={() => updateFilters({ page: String(pagination.page - 1) })}
              className="rounded-2xl border border-zinc-800/80 bg-zinc-900/80 p-3 shadow-sm transition-all hover:bg-zinc-800/80 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4 text-zinc-300" />
            </button>
            <button
              disabled={pagination.page >= pagination.totalPages || isPending}
              onClick={() => updateFilters({ page: String(pagination.page + 1) })}
              className="rounded-2xl border border-zinc-800/80 bg-zinc-900/80 p-3 shadow-sm transition-all hover:bg-zinc-800/80 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4 text-zinc-300" />
            </button>
          </div>
        </div>
      )}

      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-[2rem] border border-zinc-800 bg-zinc-950 p-6 shadow-2xl shadow-black/40">
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black text-white">Yeni Kullanici Olustur</h2>
                <p className="mt-1 text-sm text-zinc-400">
                  Kullanici hesabini panelden olustur ve baslangic planini sec.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 transition-colors hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Isim</span>
                <input
                  type="text"
                  value={createForm.name}
                  onChange={(e) => setCreateForm((current) => ({ ...current, name: e.target.value }))}
                  placeholder="Ornek Kullanici"
                  className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
              </label>

              <label className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Paket</span>
                <select
                  value={createForm.subscriptionTier}
                  onChange={(e) =>
                    setCreateForm((current) => ({
                      ...current,
                      subscriptionTier: e.target.value as AdminSubscriptionTier,
                    }))
                  }
                  className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                >
                  {ADMIN_SUBSCRIPTION_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {ADMIN_SUBSCRIPTION_TIER_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-2 md:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">E-posta</span>
                <input
                  type="email"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((current) => ({ ...current, email: e.target.value }))}
                  placeholder="isim@sirket.com"
                  className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
              </label>

              <label className="space-y-2 md:col-span-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Sifre</span>
                <input
                  type="password"
                  value={createForm.password}
                  onChange={(e) => setCreateForm((current) => ({ ...current, password: e.target.value }))}
                  placeholder="En az 10 karakter, buyuk-kucuk harf, rakam ve sembol"
                  className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
              </label>
            </div>

            <div className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm text-zinc-300">
              Secilen planin varsayilan kredisi:{" "}
              <span className="font-black text-white">{selectedPlanCredits.toLocaleString("tr-TR")}</span>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm font-bold text-zinc-300 transition-colors hover:bg-zinc-800"
              >
                Vazgec
              </button>
              <button
                type="button"
                onClick={handleCreateUser}
                disabled={isCreating}
                className="inline-flex items-center gap-2 rounded-2xl bg-red-500 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-60"
              >
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Kullanici Olustur
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminStepUpDialog
        open={pendingTierChange !== null}
        busy={stepUpBusy}
        error={stepUpError}
        title="Paket Degisimi"
        description="Paket degistirme kritik bir islemdir. Devam etmeden once sifreniz veya TOTP kodunuz ile kendinizi yeniden dogrulayin."
        onCancel={() => {
          if (stepUpBusy) return;
          setStepUpError(null);
          setPendingTierChange(null);
        }}
        onSubmit={submitTierChange}
      />
    </div>
  );
}
