"use client";

import { useCallback, useEffect, useState, type SVGProps } from "react";
import Link from "next/link";
import {
  Activity,
  DatabaseBackup,
  Download,
  Layers,
  Loader2,
  RefreshCw,
  Server,
  ToggleRight,
  Trash2,
} from "lucide-react";

import { AdminStepUpDialog } from "@/components/admin/AdminStepUpDialog";
import { formatUserRoleLabel, hasAdminCapability } from "@/lib/admin/access";
import { adminMutationFetch, withAdminStepUp } from "@/lib/admin/client-fetch";
import { type AdminStepUpPayload } from "@/lib/admin/mutation-security";

type HealthStatus = {
  database: { status: "healthy" | "error" | "unknown"; latencyMs: number };
  redis: { status: "healthy" | "error" | "unknown"; latencyMs: number };
  scraper: { status: "healthy" | "error" | "unknown"; latencyMs: number };
};

type BackupItem = {
  id: string;
  fileName: string;
  format: "logical-json";
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  createdBy: { userId: string; email: string | null };
  tableCounts: Record<string, number>;
};

type BackupConfig = {
  enabled: boolean;
  directory: string;
  retentionCount: number | null;
};

type StepUpChallenge = {
  title: string;
  description: string;
  execute: (stepUp: AdminStepUpPayload) => Promise<void>;
};

function isStepUpErrorCode(code: unknown) {
  return code === "STEP_UP_REQUIRED" || code === "STEP_UP_FAILED" || code === "STEP_UP_UNAVAILABLE";
}

function extractDownloadFileName(contentDisposition: string | null, fallback: string) {
  if (!contentDisposition) {
    return fallback;
  }

  const encodedMatch = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (encodedMatch?.[1]) {
    try {
      return decodeURIComponent(encodedMatch[1]);
    } catch {
      return fallback;
    }
  }

  const plainMatch = contentDisposition.match(/filename="([^"]+)"/i);
  return plainMatch?.[1] || fallback;
}

export function InfrastructureClient({
  adminRole,
  backupConfig,
}: {
  adminRole: string;
  backupConfig: BackupConfig;
}) {
  const [health, setHealth] = useState<HealthStatus>({
    database: { status: "unknown", latencyMs: 0 },
    redis: { status: "unknown", latencyMs: 0 },
    scraper: { status: "unknown", latencyMs: 0 },
  });
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isBackupBusy, setIsBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [activeBackupDelete, setActiveBackupDelete] = useState<string | null>(null);
  const [activeBackupDownload, setActiveBackupDownload] = useState<string | null>(null);
  const [stepUpChallenge, setStepUpChallenge] = useState<StepUpChallenge | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const canManageBackups = hasAdminCapability(adminRole, "manage_database_backups");

  const fetchHealth = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/admin/health", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setHealth(data);
      }
    } catch {
      // Ignore client polling failures.
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const fetchBackups = useCallback(async () => {
    if (!backupConfig.enabled || !canManageBackups) {
      setBackups([]);
      return;
    }

    try {
      const res = await fetch("/api/admin/backups", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setBackups([]);
        setBackupMessage({
          type: "error",
          text: data.error || "Backup listesi yuklenemedi.",
        });
        return;
      }

      setBackups(Array.isArray(data.backups) ? data.backups : []);
    } catch {
      setBackupMessage({
        type: "error",
        text: "Backup listesi getirilemedi.",
      });
    }
  }, [backupConfig.enabled, canManageBackups]);

  useEffect(() => {
    void fetchHealth();
    void fetchBackups();
    const interval = setInterval(() => {
      void fetchHealth();
    }, 30_000);

    return () => clearInterval(interval);
  }, [fetchBackups, fetchHealth]);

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
      if (!stepUpChallenge) {
        return;
      }

      setStepUpBusy(true);
      await stepUpChallenge.execute(stepUp);
      setStepUpBusy(false);
    },
    [stepUpChallenge]
  );

  const cards = [
    {
      title: "BullMQ Kuyruklari",
      description: "Is kuyruklarini izle ve yonet",
      href: "/admin/infrastructure/queues",
      icon: Layers,
      color: "text-blue-500",
      bg: "bg-blue-500/10",
    },
    {
      title: "Feature Flags",
      description: "Sistem ozelliklerini anlik ac ve kapat",
      href: "/admin/infrastructure/flags",
      icon: ToggleRight,
      color: "text-purple-500",
      bg: "bg-purple-500/10",
    },
  ];

  const getStatusColor = (status: string) => {
    switch (status) {
      case "healthy":
        return "bg-green-500";
      case "error":
        return "bg-red-500";
      default:
        return "bg-foreground/20";
    }
  };

  const formatBytes = (value: number) => {
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getBackupRowCount = (backup: BackupItem) =>
    Object.values(backup.tableCounts || {}).reduce((sum, count) => sum + Number(count || 0), 0);

  const handleCreateBackup = useCallback(() => {
    openStepUp({
      title: "Veritabani Yedegi Al",
      description:
        "Yeni veritabani yedegi olusturmak kritik bir islemdir. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin.",
      execute: async (stepUp) => {
        setIsBackupBusy(true);
        setBackupMessage(null);

        try {
          const res = await adminMutationFetch("/api/admin/backups", {
            method: "POST",
            json: withAdminStepUp(undefined, stepUp),
          });
          const data = await res.json().catch(() => ({}));

          if (!res.ok) {
            if (isStepUpErrorCode(data.code)) {
              setStepUpError(data.error || "Step-up dogrulamasi basarisiz.");
              return;
            }

            closeStepUp();
            setBackupMessage({ type: "error", text: data.error || "Backup olusturulamadi." });
            return;
          }

          closeStepUp();
          setBackupMessage({ type: "success", text: `${data.backup.fileName} olusturuldu.` });
          await fetchBackups();
        } catch {
          closeStepUp();
          setBackupMessage({ type: "error", text: "Backup istegi basarisiz oldu." });
        } finally {
          setIsBackupBusy(false);
        }
      },
    });
  }, [closeStepUp, fetchBackups, openStepUp]);

  const handleDeleteBackup = useCallback(
    (fileName: string) => {
      if (!window.confirm(`${fileName} silinsin mi?`)) {
        return;
      }

      openStepUp({
        title: "Veritabani Yedegini Sil",
        description:
          "Yedek silme islemi kritik bir mutasyondur. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin.",
        execute: async (stepUp) => {
          setActiveBackupDelete(fileName);
          setBackupMessage(null);

          try {
            const res = await adminMutationFetch(`/api/admin/backups/${encodeURIComponent(fileName)}`, {
              method: "DELETE",
              json: withAdminStepUp(undefined, stepUp),
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok) {
              if (isStepUpErrorCode(data.code)) {
                setStepUpError(data.error || "Step-up dogrulamasi basarisiz.");
                return;
              }

              closeStepUp();
              setBackupMessage({ type: "error", text: data.error || "Backup silinemedi." });
              return;
            }

            closeStepUp();
            setBackupMessage({ type: "success", text: `${fileName} silindi.` });
            await fetchBackups();
          } catch {
            closeStepUp();
            setBackupMessage({ type: "error", text: "Backup silme istegi basarisiz oldu." });
          } finally {
            setActiveBackupDelete(null);
          }
        },
      });
    },
    [closeStepUp, fetchBackups, openStepUp]
  );

  const handleDownloadBackup = useCallback(
    (fileName: string) => {
      openStepUp({
        title: "Veritabani Yedegini Indir",
        description:
          "Yedek indirme islemi hassas veri icerir. Devam etmeden once sifreniz veya TOTP kodunuz ile yeniden dogrulama yapin.",
        execute: async (stepUp) => {
          setActiveBackupDownload(fileName);
          setBackupMessage(null);

          try {
            const res = await adminMutationFetch(`/api/admin/backups/${encodeURIComponent(fileName)}/download`, {
              method: "POST",
              json: withAdminStepUp(undefined, stepUp),
            });

            if (!res.ok) {
              const data = await res.json().catch(() => ({}));

              if (isStepUpErrorCode(data.code)) {
                setStepUpError(data.error || "Step-up dogrulamasi basarisiz.");
                return;
              }

              closeStepUp();
              setBackupMessage({ type: "error", text: data.error || "Backup indirilemedi." });
              return;
            }

            const blob = await res.blob();
            const downloadName = extractDownloadFileName(res.headers.get("content-disposition"), fileName);
            const objectUrl = window.URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = objectUrl;
            anchor.download = downloadName;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.URL.revokeObjectURL(objectUrl);

            closeStepUp();
            setBackupMessage({ type: "success", text: `${downloadName} indirildi.` });
          } catch {
            closeStepUp();
            setBackupMessage({ type: "error", text: "Backup indirme istegi basarisiz oldu." });
          } finally {
            setActiveBackupDownload(null);
          }
        },
      });
    },
    [closeStepUp, openStepUp]
  );

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Altyapi</h1>
          <p className="mt-1 text-foreground/50">Sistem sagligi, operasyon araclari ve yedekleme</p>
        </div>
        <button
          onClick={() => {
            void fetchHealth();
            void fetchBackups();
          }}
          disabled={isRefreshing}
          className="rounded-xl border border-border/40 bg-white p-2 transition-colors hover:bg-foreground/5 dark:border-border/10 dark:bg-white/5"
        >
          <RefreshCw className={`h-5 w-5 ${isRefreshing ? "animate-spin text-blue-500" : "text-foreground/60"}`} />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col rounded-2xl border border-border/40 bg-white p-5 dark:border-border/10 dark:bg-white/5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`h-3 w-3 rounded-full animate-pulse ${getStatusColor(health.database.status)}`} />
              <h2 className="font-bold">PostgreSQL</h2>
            </div>
            <DatabaseIcon className="h-5 w-5 text-foreground/40" />
          </div>
          <div className="mt-auto">
            <p className="text-sm font-medium uppercase tracking-widest text-foreground/60">Durum</p>
            <p className="mt-1 text-2xl font-black">
              {health.database.status === "healthy"
                ? "Saglikli"
                : health.database.status === "error"
                  ? "Hatali"
                  : "Yukleniyor"}
            </p>
            {health.database.status === "healthy" && (
              <p className="mt-2 font-mono text-xs text-green-500">{health.database.latencyMs}ms</p>
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-border/40 bg-white p-5 dark:border-border/10 dark:bg-white/5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`h-3 w-3 rounded-full animate-pulse ${getStatusColor(health.redis.status)}`} />
              <h2 className="font-bold">Redis Cache</h2>
            </div>
            <Server className="h-5 w-5 text-foreground/40" />
          </div>
          <div className="mt-auto">
            <p className="text-sm font-medium uppercase tracking-widest text-foreground/60">Durum</p>
            <p className="mt-1 text-2xl font-black">
              {health.redis.status === "healthy" ? "Saglikli" : health.redis.status === "error" ? "Hatali" : "Yukleniyor"}
            </p>
            {health.redis.status === "healthy" && (
              <p className="mt-2 font-mono text-xs text-green-500">{health.redis.latencyMs}ms</p>
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-border/40 bg-white p-5 dark:border-border/10 dark:bg-white/5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`h-3 w-3 rounded-full animate-pulse ${getStatusColor(health.scraper.status)}`} />
              <h2 className="font-bold">Scraper (Python)</h2>
            </div>
            <Activity className="h-5 w-5 text-foreground/40" />
          </div>
          <div className="mt-auto">
            <p className="text-sm font-medium uppercase tracking-widest text-foreground/60">Durum</p>
            <p className="mt-1 text-2xl font-black">
              {health.scraper.status === "healthy" ? "Canli" : health.scraper.status === "error" ? "Erisilemiyor" : "Yukleniyor"}
            </p>
            {health.scraper.status === "healthy" && (
              <p className="mt-2 font-mono text-xs text-green-500">{health.scraper.latencyMs}ms</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="group flex items-start gap-4 rounded-2xl border border-border/40 bg-white p-5 transition-all hover:border-border/60 dark:border-border/10 dark:bg-white/5"
          >
            <div className={`rounded-xl p-3 ${card.bg}`}>
              <card.icon className={`h-5 w-5 ${card.color}`} />
            </div>
            <div>
              <p className="text-base font-bold transition-colors group-hover:text-red-500">{card.title}</p>
              <p className="mt-0.5 text-sm text-foreground/50">{card.description}</p>
            </div>
          </Link>
        ))}
      </div>

      <section className="space-y-4 rounded-[2rem] border border-border/40 bg-white p-6 dark:border-border/10 dark:bg-white/5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-orange-500/10 p-3 text-orange-500">
              <DatabaseBackup className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-black">Veritabani Yedekleri</h2>
              <p className="text-sm text-foreground/50">Panelden mantiksal JSON yedegi olustur, indir ve yonet.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreateBackup}
            disabled={!backupConfig.enabled || !canManageBackups || isBackupBusy}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-red-500 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-600 disabled:opacity-60"
          >
            {isBackupBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4" />}
            Yeni Yedek Al
          </button>
        </div>

        {!backupConfig.enabled && (
          <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-700 dark:text-amber-300">
            Admin backup ozelligi ortam degiskeni ile kapali. Aktif etmek icin <code>ADMIN_DATABASE_BACKUPS_ENABLED=true</code>
            tanimlanmali.
          </div>
        )}

        {backupMessage && (
          <div
            className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
              backupMessage.type === "success"
                ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300"
                : "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-300"
            }`}
          >
            {backupMessage.text}
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-border/30 dark:border-border/10">
          <div className="grid grid-cols-[minmax(0,2fr)_120px_120px_180px] gap-4 border-b border-border/20 bg-foreground/[0.03] px-4 py-3 text-xs font-bold uppercase tracking-wider text-foreground/50">
            <div>Dosya</div>
            <div>Boyut</div>
            <div>Satir</div>
            <div className="text-right">Aksiyon</div>
          </div>

          <div className="divide-y divide-border/10">
            {backups.map((backup) => (
              <div key={backup.id} className="grid grid-cols-[minmax(0,2fr)_120px_120px_180px] gap-4 px-4 py-4 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{backup.fileName}</p>
                  <p className="mt-1 text-xs text-foreground/50">
                    {new Date(backup.createdAt).toLocaleString("tr-TR")} | {backup.createdBy.email || backup.createdBy.userId}
                  </p>
                  <p className="mt-1 truncate font-mono text-[11px] text-foreground/35">{backup.sha256}</p>
                </div>
                <div className="font-semibold text-foreground/70">{formatBytes(backup.sizeBytes)}</div>
                <div className="font-semibold text-foreground/70">{getBackupRowCount(backup).toLocaleString("tr-TR")}</div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadBackup(backup.fileName)}
                    disabled={activeBackupDownload === backup.fileName || !backupConfig.enabled}
                    className="inline-flex items-center gap-1 rounded-xl border border-border/30 bg-transparent px-3 py-2 text-xs font-bold transition-colors hover:bg-foreground/5 disabled:opacity-50"
                  >
                    {activeBackupDownload === backup.fileName ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Indir
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBackup(backup.fileName)}
                    disabled={activeBackupDelete === backup.fileName || !backupConfig.enabled}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-500 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                  >
                    {activeBackupDelete === backup.fileName ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    Sil
                  </button>
                </div>
              </div>
            ))}

            {backups.length === 0 && (
              <div className="px-4 py-10 text-center text-sm text-foreground/45">
                {backupConfig.enabled
                  ? "Henuz olusturulmus bir veritabani yedegi yok."
                  : "Backup ozelligi devre disi oldugu icin liste gosterilmiyor."}
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-foreground/40">
          Aktif rol: <span className="font-semibold text-foreground/70">{formatUserRoleLabel(adminRole)}</span>. Yedekler
          <code className="ml-1 rounded bg-foreground/5 px-1 py-0.5">{backupConfig.directory}</code> altina yazilir.
          {backupConfig.retentionCount === null
            ? " Retention kapali; tum backup dosyalari saklanir."
            : ` Son ${backupConfig.retentionCount} backup korunur, daha eskiler otomatik temizlenir.`}
        </p>
      </section>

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

function DatabaseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M3 5V19A9 3 0 0 0 21 19V5" />
      <path d="M3 12A9 3 0 0 0 21 12" />
    </svg>
  );
}
