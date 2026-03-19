"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, Trash2 } from "lucide-react";

import { hasAdminCapability } from "@/lib/admin/access";
import { AdminReadError, adminMutationFetch, adminReadFetch } from "@/lib/admin/client-fetch";

type RedisKey = {
  key: string;
  type: string;
  ttlSeconds: number;
  sizeBytes: number;
  preview: string;
};

export function CacheExplorerClient({ adminRole }: { adminRole: string }) {
  const [keys, setKeys] = useState<RedisKey[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"namespace" | "exact">("namespace");
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isWriteAllowed = hasAdminCapability(adminRole, "manage_cache");

  const fetchKeys = useCallback(
    async (nextOptions?: { append?: boolean; cursor?: string | null }) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("mode", mode);
        if (query.trim()) {
          params.set("query", query.trim());
        }
        if (nextOptions?.cursor) {
          params.set("cursor", nextOptions.cursor);
        }
        const data = await adminReadFetch<{ keys?: RedisKey[]; nextCursor?: string | null }>(
          `/api/admin/cache?${params.toString()}`,
          { fallbackMessage: "Cache listesi yuklenemedi." }
        );
        setKeys((current) =>
          nextOptions?.append ? [...current, ...((data?.keys || []) as RedisKey[])] : ((data?.keys || []) as RedisKey[])
        );
        setNextCursor(data?.nextCursor || null);
      } catch (fetchError) {
        setError(fetchError instanceof AdminReadError ? fetchError.message : "Cache listesi yuklenemedi.");
      } finally {
        setLoading(false);
      }
    },
    [mode, query]
  );

  useEffect(() => {
    void fetchKeys();
  }, [fetchKeys]);

  const handleDelete = async (key: string) => {
    if (!confirm(`"${key}" exact cache key'i silinecek. Emin misiniz?`)) return;

    setDeletingId(key);
    try {
      const response = await adminMutationFetch(`/api/admin/cache?key=${encodeURIComponent(key)}`, {
        method: "DELETE",
      });
      if (response.ok) {
        setKeys((current) => current.filter((item) => item.key !== key));
      } else {
        const payload = await response.json().catch(() => ({}));
        alert(payload.error || "Silme islemi basarisiz.");
      }
    } catch {
      alert("Baglanti hatasi.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black tracking-tight">Cache Explorer</h1>
        <p className="mt-1 text-foreground/50">
          Redis anahtarlarini SCAN ile listeleyin. Yalnizca exact key veya namespace prefix kullanin.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2 rounded-2xl border border-border/20 bg-white/5 p-1">
          <button
            type="button"
            onClick={() => setMode("namespace")}
            className={`rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-wider ${mode === "namespace" ? "bg-red-500 text-white" : "text-foreground/55"}`}
          >
            Namespace
          </button>
          <button
            type="button"
            onClick={() => setMode("exact")}
            className={`rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-wider ${mode === "exact" ? "bg-red-500 text-white" : "text-foreground/55"}`}
          >
            Exact Key
          </button>
        </div>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
          <input
            type="text"
            placeholder={mode === "namespace" ? "orn: search:results:" : "orn: search:results:istanbul:coffee"}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                void fetchKeys();
              }
            }}
            className="w-full rounded-xl border border-border/40 bg-white px-10 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-border/10 dark:bg-white/5"
          />
        </div>

        <button
          type="button"
          onClick={() => void fetchKeys()}
          disabled={loading}
          className="rounded-xl border border-border/40 bg-white p-2.5 transition-colors hover:bg-foreground/5 disabled:opacity-50 dark:border-border/10 dark:bg-white/5"
        >
          <RefreshCw className={`h-5 w-5 text-foreground/60 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/40 bg-white dark:border-border/10 dark:bg-white/5">
        {error ? (
          <div className="border-b border-border/20 px-4 py-3 text-sm text-red-400">
            {error}
          </div>
        ) : null}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/20">
                <th className="p-4 text-left font-bold text-foreground/60">Anahtar</th>
                <th className="p-4 text-left font-bold text-foreground/60">Tip</th>
                <th className="p-4 text-left font-bold text-foreground/60">TTL</th>
                <th className="hidden p-4 text-left font-bold text-foreground/60 lg:table-cell">Onizleme</th>
                <th className="p-4 text-right font-bold text-foreground/60">Aksiyon</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((keyData) => (
                <tr key={keyData.key} className="border-b border-border/10">
                  <td className="max-w-lg break-all p-4 font-mono text-xs font-bold text-foreground/80">{keyData.key}</td>
                  <td className="p-4">
                    <span className="rounded bg-foreground/5 px-2 py-1 text-xs font-bold uppercase">{keyData.type}</span>
                  </td>
                  <td className="p-4 text-xs text-foreground/60">
                    {keyData.ttlSeconds < 0 ? "Kalici" : `${keyData.ttlSeconds} sn`}
                  </td>
                  <td className="hidden max-w-xs truncate p-4 text-xs text-foreground/50 lg:table-cell">
                    {keyData.preview || `${keyData.sizeBytes} fields`}
                  </td>
                  <td className="p-4 text-right">
                    {isWriteAllowed ? (
                      <button
                        type="button"
                        onClick={() => handleDelete(keyData.key)}
                        disabled={deletingId === keyData.key}
                        className="inline-flex items-center gap-1.5 rounded bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Exact Delete
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {keys.length === 0 && !loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-foreground/40">
                    Eslesen cache anahtari bulunamadi.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {nextCursor ? (
        <button
          type="button"
          onClick={() => void fetchKeys({ append: true, cursor: nextCursor })}
          disabled={loading}
          className="rounded-xl border border-border/40 bg-white px-4 py-2.5 text-sm font-bold transition-colors hover:bg-foreground/5 disabled:opacity-50 dark:border-border/10 dark:bg-white/5"
        >
          Daha Fazla Yukle
        </button>
      ) : null}
    </div>
  );
}
