"use client";

import Link from "next/link";
import { Fragment, useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";

import { hasAdminCapability } from "@/lib/admin/access";

type AuditEntry = {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  diff: unknown;
  result: string | null;
  ip: string | null;
  userAgent: string | null;
  route: string | null;
  requestId: string | null;
  metadata: unknown;
  createdAt: string;
  actor: { email: string | null; name: string | null } | null;
};

type Props = {
  adminRole: string;
  logs: AuditEntry[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  filters: { action: string; search: string; targetType: string; result: string };
};

export function AuditLogClient({ adminRole, logs, pagination, filters }: Props) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(filters.search);
  const [actionInput, setActionInput] = useState(filters.action);
  const [targetTypeInput, setTargetTypeInput] = useState(filters.targetType);
  const [resultInput, setResultInput] = useState(filters.result);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canExport = hasAdminCapability(adminRole, "export_audit_log");

  const exportHref = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.search) params.set("search", filters.search);
    if (filters.action) params.set("action", filters.action);
    if (filters.targetType) params.set("targetType", filters.targetType);
    if (filters.result) params.set("result", filters.result);
    return `/api/admin/audit-log/export${params.toString() ? `?${params.toString()}` : ""}`;
  }, [filters.action, filters.result, filters.search, filters.targetType]);

  const updateFilters = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams();
      const merged = {
        search: filters.search,
        action: filters.action,
        targetType: filters.targetType,
        result: filters.result,
        page: "1",
        ...updates,
      };

      for (const [key, value] of Object.entries(merged)) {
        if (value) params.set(key, value);
      }

      startTransition(() => {
        router.push(`/admin/audit-log?${params.toString()}`);
      });
    },
    [filters.action, filters.result, filters.search, filters.targetType, router]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Audit Log</h1>
          <p className="text-sm text-foreground/50" suppressHydrationWarning>
            {pagination.total.toLocaleString("tr-TR")} immutable olay kaydi
          </p>
        </div>

        {canExport ? (
          <Link
            href={exportHref}
            className="inline-flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-600"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </Link>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") updateFilters({ search: searchInput.trim() });
            }}
            placeholder="Actor e-posta, targetId veya requestId"
            className="w-full rounded-xl border border-border/40 bg-white px-10 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
          />
        </div>

        <input
          value={actionInput}
          onChange={(event) => setActionInput(event.target.value)}
          onBlur={() => updateFilters({ action: actionInput.trim() })}
          placeholder="Action"
          className="rounded-xl border border-border/40 bg-white px-4 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
        />

        <input
          value={targetTypeInput}
          onChange={(event) => setTargetTypeInput(event.target.value)}
          onBlur={() => updateFilters({ targetType: targetTypeInput.trim() })}
          placeholder="Target type"
          className="rounded-xl border border-border/40 bg-white px-4 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
        />

        <select
          value={resultInput}
          onChange={(event) => {
            setResultInput(event.target.value);
            updateFilters({ result: event.target.value });
          }}
          className="rounded-xl border border-border/40 bg-white px-4 py-2.5 text-sm dark:border-border/10 dark:bg-white/5"
        >
          <option value="">Tum Sonuclar</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
          <option value="blocked">Blocked</option>
        </select>

        <button
          type="button"
          onClick={() =>
            updateFilters({
              search: searchInput.trim(),
              action: actionInput.trim(),
              targetType: targetTypeInput.trim(),
              result: resultInput,
            })
          }
          className="rounded-xl bg-foreground px-4 py-2.5 text-sm font-bold text-background transition-colors hover:bg-foreground/85"
        >
          {isPending ? "..." : "Filtrele"}
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/40 bg-white dark:border-border/10 dark:bg-white/5">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/20">
                <th className="p-4 text-left font-bold text-foreground/60">Zaman</th>
                <th className="p-4 text-left font-bold text-foreground/60">Actor</th>
                <th className="p-4 text-left font-bold text-foreground/60">Action</th>
                <th className="p-4 text-left font-bold text-foreground/60">Target</th>
                <th className="p-4 text-left font-bold text-foreground/60">Result</th>
                <th className="p-4 text-left font-bold text-foreground/60">Request</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <Fragment key={log.id}>
                  <tr
                    onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                    className="cursor-pointer border-b border-border/10 align-top transition-colors hover:bg-foreground/[0.02]"
                  >
                    <td className="p-4 text-xs text-foreground/50" suppressHydrationWarning>
                      {new Date(log.createdAt).toLocaleString("tr-TR")}
                    </td>
                    <td className="p-4">
                      <div className="font-semibold">{log.actor?.email || log.actor?.name || log.actorUserId || "Sistem"}</div>
                      <div className="text-[11px] text-foreground/45">{log.actorRole || "-"}</div>
                    </td>
                    <td className="p-4">
                      <span className="rounded bg-foreground/5 px-2 py-1 text-xs font-bold">{log.action}</span>
                    </td>
                    <td className="p-4 text-xs text-foreground/55">
                      {log.targetType || "-"}
                      <div className="mt-1 font-mono text-[11px]">{log.targetId || "-"}</div>
                    </td>
                    <td className="p-4">
                      <span className="rounded bg-red-500/10 px-2 py-1 text-[11px] font-bold uppercase text-red-300">
                        {log.result || "success"}
                      </span>
                    </td>
                    <td className="p-4 text-xs text-foreground/45">
                      <div>{log.requestId || "-"}</div>
                      <div className="mt-1">{log.route || "-"}</div>
                    </td>
                  </tr>
                  {expandedId === log.id ? (
                    <tr>
                      <td colSpan={6} className="bg-foreground/[0.02] p-4">
                        <div className="grid gap-4 md:grid-cols-2">
                          <div>
                            <div className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-foreground/55">Diff</div>
                            <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-foreground/60">
                              {JSON.stringify(log.diff, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <div className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-foreground/55">Metadata</div>
                            <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-foreground/60">
                              {JSON.stringify(
                                {
                                  ip: log.ip,
                                  userAgent: log.userAgent,
                                  route: log.route,
                                  requestId: log.requestId,
                                  metadata: log.metadata,
                                },
                                null,
                                2
                              )}
                            </pre>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}

              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-foreground/40">
                    Kayit bulunamadi.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {pagination.totalPages > 1 ? (
        <div className="flex items-center justify-between">
          <p className="text-sm text-foreground/40">
            Sayfa {pagination.page} / {pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <button
              disabled={pagination.page <= 1}
              onClick={() => updateFilters({ page: String(pagination.page - 1) })}
              className="rounded-xl border border-border/40 bg-white p-2 transition-colors hover:bg-foreground/5 disabled:opacity-30 dark:border-border/10 dark:bg-white/5"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => updateFilters({ page: String(pagination.page + 1) })}
              className="rounded-xl border border-border/40 bg-white p-2 transition-colors hover:bg-foreground/5 disabled:opacity-30 dark:border-border/10 dark:bg-white/5"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
