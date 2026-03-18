"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { CommandCenterClient } from "./CommandCenterClient";
import { adminMutationFetch } from "@/lib/admin/client-fetch";

type Stats = {
    totalUsers: number;
    todayUsers: number;
    todayCreditsSpent: number;
    todaySearches: number;
    totalPlaces: number;
    failedScrapes24h: number;
    failedWebhooks: number;
    mrr: number;
    usersByTier: { tier: string; count: number }[];
};

type Transaction = {
    id: string;
    amount: number;
    type: string;
    description: string | null;
    createdAt: string;
    user: { email: string | null; name: string | null };
};

type AuditEntry = {
    id: string;
    action: string;
    createdAt: string;
    ip: string | null;
    user: { email: string | null; name: string | null } | null;
};

export function CommandCenterWrapper() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [stats, setStats] = useState<Stats | null>(null);
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            setLoading(true);
            setError(null);
            try {
                const [statsRes, auditRes] = await Promise.all([
                    adminMutationFetch("/api/admin/stats", { method: "GET" }),
                    adminMutationFetch("/api/admin/audit-log?limit=8", { method: "GET" }),
                ]);

                const statsData = await statsRes.json();
                const auditData = await auditRes.json();

                if (cancelled) return;

                setStats({
                    totalUsers: statsData.overview?.totalUsers ?? 0,
                    todayUsers: statsData.overview?.todayUsers ?? 0,
                    todayCreditsSpent: statsData.overview?.todayCreditsSpent ?? 0,
                    todaySearches: statsData.overview?.todaySearches ?? 0,
                    totalPlaces: statsData.overview?.totalPlaces ?? 0,
                    failedScrapes24h: statsData.overview?.failedScrapes ?? 0,
                    failedWebhooks: statsData.overview?.failedWebhooks ?? 0,
                    mrr: statsData.overview?.mrr ?? 0,
                    usersByTier: statsData.usersByTier ?? [],
                });

                setTransactions(
                    (statsData.recentTransactions ?? []).map((t: any) => ({
                        ...t,
                        createdAt: typeof t.createdAt === "string" ? t.createdAt : new Date(t.createdAt).toISOString(),
                    }))
                );

                setAuditLogs(
                    (auditData.logs ?? auditData.items ?? []).slice(0, 8).map((l: any) => ({
                        id: l.id,
                        action: l.action,
                        createdAt: typeof l.createdAt === "string" ? l.createdAt : new Date(l.createdAt).toISOString(),
                        ip: l.ip ?? null,
                        user: l.actor ?? l.user ?? null,
                    }))
                );
            } catch (e: any) {
                if (!cancelled) {
                    setError(e?.message || "İstatistikler yüklenemedi.");
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, []);

    if (loading) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-red-500" />
            </div>
        );
    }

    if (error || !stats) {
        return (
            <div className="rounded-2xl border border-red-500/25 bg-red-500/10 p-8 text-center text-red-200">
                {error || "Veriler yüklenemedi."}
            </div>
        );
    }

    return (
        <CommandCenterClient
            stats={stats}
            recentTransactions={transactions}
            recentAuditLogs={auditLogs}
        />
    );
}
