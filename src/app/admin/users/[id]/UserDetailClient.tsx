"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
    ArrowLeft,
    Ban,
    CheckCircle,
    Coins,
    Key,
    Shield,
    Search,
    ScrollText,
    AlertTriangle,
} from "lucide-react";
import Link from "next/link";

type Props = {
    user: any;
    transactions: any[];
    searchHistory: any[];
    apiKeys: any[];
    auditLogs: any[];
    adminRole: string;
};

type Tab = "profile" | "credits" | "searches" | "apikeys" | "audit";

export function UserDetailClient({
    user,
    transactions,
    searchHistory,
    apiKeys,
    auditLogs,
    adminRole,
}: Props) {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<Tab>("profile");
    const [loading, setLoading] = useState(false);
    const [creditAmount, setCreditAmount] = useState("");
    const [creditReason, setCreditReason] = useState("");
    const [banReason, setBanReason] = useState("");
    const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [isUpdatingTier, setIsUpdatingTier] = useState(false);
    const [isImpersonating, setIsImpersonating] = useState(false);

    const isWriteAllowed = true;

    const handleCreditAdjust = useCallback(async () => {
        const amount = parseInt(creditAmount, 10);
        if (!amount || !creditReason.trim()) {
            setMessage({ type: "error", text: "Miktar ve sebep giriniz." });
            return;
        }
        setLoading(true);
        setMessage(null);
        try {
            const res = await fetch(`/api/admin/users/${user.id}/credits`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ amount, reason: creditReason }),
            });
            const data = await res.json();
            if (res.ok) {
                setMessage({ type: "success", text: `Bakiye güncellendi: ${data.previousCredits} → ${data.newCredits}` });
                setCreditAmount("");
                setCreditReason("");
                router.refresh();
            } else {
                setMessage({ type: "error", text: data.error || "Hata oluştu." });
            }
        } catch {
            setMessage({ type: "error", text: "Bağlantı hatası." });
        }
        setLoading(false);
    }, [creditAmount, creditReason, user.id, router]);

    const handleBan = useCallback(async () => {
        if (!banReason.trim()) {
            setMessage({ type: "error", text: "Ban sebebi giriniz." });
            return;
        }
        if (!confirm(`${user.email} kullanıcısını yasaklamak istediğinize emin misiniz?`)) return;

        setLoading(true);
        setMessage(null);
        try {
            const res = await fetch(`/api/admin/users/${user.id}/ban`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reason: banReason }),
            });
            const data = await res.json();
            if (res.ok) {
                setMessage({ type: "success", text: "Kullanıcı yasaklandı." });
                setBanReason("");
                router.refresh();
            } else {
                setMessage({ type: "error", text: data.error || "Hata oluştu." });
            }
        } catch {
            setMessage({ type: "error", text: "Bağlantı hatası." });
        }
        setLoading(false);
    }, [banReason, user.id, user.email, router]);

    const handleUnban = useCallback(async () => {
        if (!confirm(`${user.email} kullanıcısının yasağını kaldırmak istediğinize emin misiniz?`)) return;

        setLoading(true);
        setMessage(null);
        try {
            const res = await fetch(`/api/admin/users/${user.id}/ban`, { method: "DELETE" });
            const data = await res.json();
            if (res.ok) {
                setMessage({ type: "success", text: "Yasak kaldırıldı." });
                router.refresh();
            } else {
                setMessage({ type: "error", text: data.error || "Hata oluştu." });
            }
        } catch {
            setMessage({ type: "error", text: "Bağlantı hatası." });
        }
        setLoading(false);
    }, [user.id, user.email, router]);

    const handleTierChange = useCallback(async (newTier: string) => {
        if (!confirm(`${user.email} kullanıcısının paketini ${newTier} olarak değiştirmek istediğinize emin misiniz?`)) return;

        setIsUpdatingTier(true);
        setMessage(null);
        try {
            const res = await fetch(`/api/admin/users/${user.id}/tier`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tier: newTier }),
            });
            const data = await res.json();
            if (res.ok) {
                setMessage({ type: "success", text: `Abonelik paketi ${newTier} yapıldı.` });
                router.refresh();
            } else {
                setMessage({ type: "error", text: data.error || "Hata oluştu." });
            }
        } catch {
            setMessage({ type: "error", text: "Bağlantı hatası." });
        }
        setIsUpdatingTier(false);
    }, [user.id, user.email, router]);

    const handleRevokeApiKey = useCallback(async (keyId: string, fingerprint: string) => {
        if (!confirm(`${user.email} kullanıcısının zakrom_***${fingerprint} anahtarını iptal etmek istediğinize emin misiniz?`)) return;

        setLoading(true);
        setMessage(null);
        try {
            const res = await fetch(`/api/admin/users/${user.id}/apikeys/${keyId}`, { method: "DELETE" });
            const data = await res.json();
            if (res.ok) {
                setMessage({ type: "success", text: "API Key iptal edildi." });
                router.refresh();
            } else {
                setMessage({ type: "error", text: data.error || "Hata oluştu." });
            }
        } catch {
            setMessage({ type: "error", text: "Bağlantı hatası." });
        }
        setLoading(false);
    }, [user.id, user.email, router]);

    const handleImpersonate = useCallback(async () => {
        if (!confirm(`${user.email} kullanıcısının kimliğine bürünmek istediğinize emin misiniz?`)) return;

        setIsImpersonating(true);
        setMessage(null);
        try {
            const res = await fetch(`/api/admin/users/${user.id}/impersonate`, { method: "POST" });
            const data = await res.json();
            if (res.ok) {
                // Hard redirect to dashboard
                window.location.href = data.redirectUrl;
            } else {
                setMessage({ type: "error", text: data.error || "Hata oluştu." });
                setIsImpersonating(false);
            }
        } catch {
            setMessage({ type: "error", text: "Bağlantı hatası." });
            setIsImpersonating(false);
        }
    }, [user.id, user.email]);

    const tabs: { id: Tab; label: string; icon: any }[] = [
        { id: "profile", label: "Profil", icon: Shield },
        { id: "credits", label: "Krediler", icon: Coins },
        { id: "searches", label: "Aramalar", icon: Search },
        { id: "apikeys", label: "API Keys", icon: Key },
        { id: "audit", label: "Audit Log", icon: ScrollText },
    ];

    return (
        <div className="space-y-6">
            {/* Back + Header */}
            <div className="flex items-center gap-4">
                <Link href="/admin/users" className="p-2 rounded-xl hover:bg-foreground/5 transition-colors">
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <div className="flex-1">
                    <div className="flex items-center gap-3">
                        <h1 className="text-2xl font-black">{user.name || user.email || "Bilinmeyen"}</h1>
                        {user.banned && (
                            <span className="flex items-center gap-1 text-xs font-bold text-red-500 bg-red-500/10 px-2 py-0.5 rounded-full">
                                <Ban className="w-3 h-3" /> YASAKLI
                            </span>
                        )}
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-foreground/5">
                            {user.role}
                        </span>
                    </div>
                    <p className="text-sm text-foreground/50">{user.email}</p>
                </div>
            </div>

            {/* Message */}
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

            {/* Tabs */}
            <div className="flex gap-1 p-1 rounded-2xl bg-foreground/5">
                {tabs.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${activeTab === tab.id
                            ? "bg-white dark:bg-white/10 shadow-sm text-foreground"
                            : "text-foreground/50 hover:text-foreground"
                            }`}
                    >
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Tab Content */}
            <div className="rounded-2xl bg-white dark:bg-white/5 border border-border/40 dark:border-border/10 p-6">
                {activeTab === "profile" && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                            <InfoField label="ID" value={user.id} mono />
                            <InfoField label="E-posta" value={user.email} />
                            <InfoField label="İsim" value={user.name} />
                            <InfoField label="Rol" value={user.role} />

                            <div>
                                <p className="text-xs font-semibold text-foreground/50 mb-0.5">Paket</p>
                                {isWriteAllowed ? (
                                    <select
                                        value={user.subscriptionTier}
                                        disabled={isUpdatingTier}
                                        onChange={(e) => handleTierChange(e.target.value)}
                                        className="w-full xs:w-auto px-2 py-1 -ml-2 rounded border border-border/20 bg-foreground/5 text-sm font-semibold"
                                    >
                                        <option value="FREE">FREE</option>
                                        <option value="STARTER">STARTER</option>
                                        <option value="PRO">PRO</option>
                                        <option value="BUSINESS">BUSINESS</option>
                                    </select>
                                ) : (
                                    <p className="text-sm font-semibold truncate">{user.subscriptionTier}</p>
                                )}
                            </div>

                            <InfoField label="Kredi" value={user.credits} />
                            <InfoField label="2FA TOTP" value={user.twoFactorTotpEnabled ? "Aktif" : "Kapalı"} />
                            <InfoField label="2FA Email" value={user.twoFactorEmailEnabled ? "Aktif" : "Kapalı"} />
                            <InfoField label="Stripe Customer" value={user.stripeCustomerId || "—"} mono />
                            <InfoField label="Son Giriş" value={user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString("tr-TR") : "—"} />
                            <InfoField label="Son Giriş IP" value={user.lastLoginIp || "—"} mono />
                            <InfoField label="Kayıt Tarihi" value={new Date(user.createdAt).toLocaleString("tr-TR")} />
                        </div>

                        {user.banned && user.bannedReason && (
                            <div className="p-4 rounded-xl bg-red-500/5 border border-red-500/20">
                                <p className="text-sm font-bold text-red-500 mb-1">Ban Sebebi</p>
                                <p className="text-sm">{user.bannedReason}</p>
                                <p className="text-xs text-foreground/40 mt-1">
                                    {user.bannedAt && new Date(user.bannedAt).toLocaleString("tr-TR")}
                                </p>
                            </div>
                        )}

                        {/* Ban/Unban Actions */}
                        {isWriteAllowed && (
                            <div className="border-t border-border/20 pt-6 space-y-4">
                                <h3 className="text-base font-bold text-foreground/70">İşlemler</h3>
                                {user.banned ? (
                                    <button
                                        onClick={handleUnban}
                                        disabled={loading}
                                        className="px-4 py-2 rounded-xl text-sm font-bold bg-green-500/10 text-green-600 hover:bg-green-500/20 transition-colors disabled:opacity-50"
                                    >
                                        <CheckCircle className="w-4 h-4 inline mr-2" />
                                        Yasağı Kaldır
                                    </button>
                                ) : (
                                    <div className="flex gap-3 items-end">
                                        <div className="flex-1 max-w-sm">
                                            <label className="text-xs font-semibold text-foreground/50 block mb-1">Ban Sebebi</label>
                                            <input
                                                type="text"
                                                value={banReason}
                                                onChange={(e) => setBanReason(e.target.value)}
                                                placeholder="Sebebi giriniz..."
                                                className="w-full px-3 py-2 rounded-xl bg-foreground/5 border border-border/40 text-sm"
                                            />
                                        </div>
                                        <button
                                            onClick={handleBan}
                                            disabled={loading || !banReason.trim()}
                                            className="px-4 py-2 rounded-xl text-sm font-bold bg-red-500/10 text-red-600 hover:bg-red-500/20 transition-colors disabled:opacity-50"
                                        >
                                            <Ban className="w-4 h-4 inline mr-2" />
                                            Yasakla
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === "credits" && (
                    <div className="space-y-6">
                        {/* Credit Adjust Form */}
                        {isWriteAllowed && (
                            <div className="p-4 rounded-xl bg-foreground/[0.02] border border-border/20 space-y-3">
                                <h3 className="text-sm font-bold">Bakiye Düzenle</h3>
                                <div className="flex gap-3 items-end flex-wrap">
                                    <div>
                                        <label className="text-xs font-semibold text-foreground/50 block mb-1">Miktar</label>
                                        <input
                                            type="number"
                                            value={creditAmount}
                                            onChange={(e) => setCreditAmount(e.target.value)}
                                            placeholder="+100 veya -50"
                                            className="w-32 px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 text-sm"
                                        />
                                    </div>
                                    <div className="flex-1 min-w-[200px]">
                                        <label className="text-xs font-semibold text-foreground/50 block mb-1">Sebep</label>
                                        <input
                                            type="text"
                                            value={creditReason}
                                            onChange={(e) => setCreditReason(e.target.value)}
                                            placeholder="Sebebi giriniz..."
                                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-border/40 text-sm"
                                        />
                                    </div>
                                    <button
                                        onClick={handleCreditAdjust}
                                        disabled={loading}
                                        className="px-4 py-2 rounded-xl text-sm font-bold bg-red-500 text-white hover:bg-red-600 transition-colors disabled:opacity-50"
                                    >
                                        Uygula
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Transaction List */}
                        <div>
                            <h3 className="text-sm font-bold mb-3">Kredi Geçmişi</h3>
                            <div className="space-y-2">
                                {transactions.map((t: any) => (
                                    <div key={t.id} className="flex items-center justify-between py-2 border-b border-border/10">
                                        <div>
                                            <p className="text-sm font-semibold">{t.type}</p>
                                            <p className="text-xs text-foreground/40">{t.description || "—"}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className={`text-sm font-bold ${t.amount >= 0 ? "text-green-500" : "text-red-500"}`}>
                                                {t.amount >= 0 ? "+" : ""}{t.amount}
                                            </p>
                                            <p className="text-xs text-foreground/30">
                                                {new Date(t.createdAt).toLocaleString("tr-TR")}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                                {transactions.length === 0 && (
                                    <p className="text-sm text-foreground/40 text-center py-4">Kredi hareketi yok.</p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === "searches" && (
                    <div className="space-y-2">
                        {searchHistory.map((s: any) => (
                            <div key={s.id} className="flex items-center justify-between py-2 border-b border-border/10">
                                <div>
                                    <p className="text-sm font-semibold">{s.city}</p>
                                    <p className="text-xs text-foreground/40">{s.keyword}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-sm font-bold">{s.resultCount} sonuç</p>
                                    <p className="text-xs text-foreground/30">
                                        {new Date(s.createdAt).toLocaleString("tr-TR")}
                                    </p>
                                </div>
                            </div>
                        ))}
                        {searchHistory.length === 0 && (
                            <p className="text-sm text-foreground/40 text-center py-4">Arama geçmişi yok.</p>
                        )}
                    </div>
                )}

                {activeTab === "apikeys" && (
                    <div className="space-y-2">
                        {apiKeys.map((k: any) => (
                            <div key={k.id} className="flex items-center justify-between py-3 border-b border-border/10">
                                <div>
                                    <p className="text-sm font-mono font-bold">
                                        zakrom_***{k.fingerprint}
                                    </p>
                                    <p className="text-xs text-foreground/40">
                                        {k.scopes.join(", ")} · {k.rateLimitPerMin} req/min
                                    </p>
                                </div>
                                <div className="text-right flex flex-col items-end gap-1">
                                    {k.revokedAt ? (
                                        <span className="text-xs font-bold text-red-500">İptal Edildi</span>
                                    ) : new Date(k.expiresAt) < new Date() ? (
                                        <span className="text-xs font-bold text-orange-500">Süresi Dolmuş</span>
                                    ) : (
                                        <div className="flex items-center gap-2">
                                            {isWriteAllowed && (
                                                <button
                                                    onClick={() => handleRevokeApiKey(k.id, k.fingerprint)}
                                                    disabled={loading}
                                                    className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-red-500/10 text-red-600 hover:bg-red-500/20 transition-colors disabled:opacity-50"
                                                >
                                                    İptal Et
                                                </button>
                                            )}
                                            <span className="text-xs font-bold text-green-500">Aktif</span>
                                        </div>
                                    )}
                                    <p className="text-xs text-foreground/30">
                                        Son kullanım: {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString("tr-TR") : "—"}
                                    </p>
                                </div>
                            </div>
                        ))}
                        {apiKeys.length === 0 && (
                            <p className="text-sm text-foreground/40 text-center py-4">API key bulunamadı.</p>
                        )}
                    </div>
                )}

                {activeTab === "audit" && (
                    <div className="space-y-2">
                        {auditLogs.map((l: any) => (
                            <div key={l.id} className="flex items-center justify-between py-2 border-b border-border/10">
                                <div>
                                    <p className="text-sm font-semibold">{l.action}</p>
                                    <p className="text-xs text-foreground/40">{l.route || "—"}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-xs font-mono text-foreground/40">{l.ip || "—"}</p>
                                    <p className="text-xs text-foreground/30">
                                        {new Date(l.createdAt).toLocaleString("tr-TR")}
                                    </p>
                                </div>
                            </div>
                        ))}
                        {auditLogs.length === 0 && (
                            <p className="text-sm text-foreground/40 text-center py-4">Audit log kaydı yok.</p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function InfoField({
    label,
    value,
    mono,
}: {
    label: string;
    value: any;
    mono?: boolean;
}) {
    return (
        <div>
            <p className="text-xs font-semibold text-foreground/50 mb-0.5">{label}</p>
            <p className={`text-sm font-semibold ${mono ? "font-mono text-xs" : ""} truncate`}>
                {value ?? "—"}
            </p>
        </div>
    );
}
