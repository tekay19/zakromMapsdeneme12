"use client";

import { useEffect, useState } from "react";
import { CreditCard, Zap, BarChart3, ArrowUpRight, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { PLANS, type SubscriptionTier } from "@/lib/plans";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { dashboardCheckoutRequest, dashboardCreditHistoryRequest, dashboardPortalRequest } from "@/app/dashboard/dashboard-api";
import { UsageHistoryTable } from "./UsageHistoryTable";

interface BillingTabProps {
    userProfile: any;
    history: any[];
    onUpdate: () => void;
}

export default function BillingTab({ userProfile, history, onUpdate: _onUpdate }: BillingTabProps) {
    const paymentsMockEnabled = process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK === "true";
    const [loadingPortal, setLoadingPortal] = useState(false);
    const [transactions, setTransactions] = useState<any[]>([]);
    const [billingNotice, setBillingNotice] = useState<{ type: "error" | "info"; text: string } | null>(null);

    useEffect(() => {
        dashboardCreditHistoryRequest().then(setTransactions).catch(() => setTransactions([]));
    }, []);

    const handlePortalRedirect = async () => {
        setLoadingPortal(true);
        setBillingNotice(null);
        try {
            const res = await dashboardPortalRequest();
            if (res?.url) {
                window.location.href = res.url;
                return;
            }

            setBillingNotice({ type: "error", text: "The portal redirect link could not be loaded." });
        } catch (error) {
            console.error(error);
            setBillingNotice({ type: "error", text: "The portal redirect failed." });
        } finally {
            setLoadingPortal(false);
        }
    };

    const handleCheckout = async (tier: string) => {
        if (tier === userProfile?.subscriptionTier) return;
        setBillingNotice(null);
        try {
            const { url } = await dashboardCheckoutRequest(tier as SubscriptionTier);
            if (url) {
                window.location.href = url;
                return;
            }

            setBillingNotice({ type: "error", text: "The payment page link could not be loaded." });
        } catch (err: any) {
            setBillingNotice({ type: "error", text: "The payment page failed: " + err.message });
        }
    };

    const currentPlan = PLANS[userProfile?.subscriptionTier as SubscriptionTier] || PLANS.FREE;
    const isFree = userProfile?.subscriptionTier === "FREE";
    const chartData = history
        .map((entry) => ({
            date: new Date(entry.createdAt).toLocaleDateString("en-US", { day: "numeric", month: "short" }),
            credits: 1,
        }))
        .reverse();

    return (
        <div className="space-y-8">
            {billingNotice && (
                <div
                    className={cn(
                        "rounded-2xl border px-5 py-4 text-sm font-medium",
                        billingNotice.type === "error"
                            ? "border-red-500/25 bg-red-500/10 text-red-100"
                            : "border-blue-500/25 bg-blue-500/10 text-blue-100"
                    )}
                >
                    {billingNotice.text}
                </div>
            )}
            {paymentsMockEnabled && (
                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-5 py-4 text-sm text-amber-100">
                    Test mode is active. The plan and credit payment flows on this screen do not charge real money.
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="glass-card rounded-3xl p-8 border border-border/10 bg-gradient-to-br from-foreground/5 to-white/[0.02] relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-3">
                        <div className="px-3 py-1 bg-muted/20 rounded-full text-[10px] font-bold uppercase tracking-widest text-foreground/60 border border-border/5">
                            {isFree ? "Free" : "Active Plan"}
                        </div>
                    </div>

                    <div className="mb-6">
                        <div className="w-12 h-12 rounded-2xl bg-primary/20 flex items-center justify-center text-primary mb-4">
                            <Zap className="w-6 h-6" />
                        </div>
                        <h3 className="text-2xl font-bold text-foreground mb-1">{currentPlan.name} Plan</h3>
                        <p className="text-sm text-foreground/70">
                            Renewal: {userProfile?.subscriptionEndDate ? new Date(userProfile.subscriptionEndDate).toLocaleDateString("en-US") : "Unlimited"}
                        </p>
                    </div>

                    <div className="space-y-4 mb-8">
                        <div>
                            <div className="flex justify-between text-xs font-bold text-foreground/60 mb-2">
                                <span>CREDIT BALANCE</span>
                                <span>{userProfile?.credits} / {currentPlan.credits}</span>
                            </div>
                            <div className="w-full h-2 bg-muted/40 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-primary transition-all duration-1000 ease-out"
                                    style={{ width: `${Math.min((userProfile?.credits / currentPlan.credits) * 100, 100)}%` }}
                                />
                            </div>
                        </div>
                    </div>

                    {!isFree ? (
                        <button
                            onClick={handlePortalRedirect}
                            disabled={loadingPortal}
                            className="w-full py-3 bg-muted/30 hover:bg-muted/50 border border-border/10 rounded-xl text-foreground font-bold text-sm transition-all flex items-center justify-center gap-2"
                        >
                            {loadingPortal ? (
                                <span>Redirecting...</span>
                            ) : (
                                <>
                                    <CreditCard className="w-4 h-4" /> Manage Subscription
                                </>
                            )}
                        </button>
                    ) : (
                        <div className="p-4 bg-primary/10 rounded-xl border border-primary/20 text-xs text-primary/80 leading-relaxed">
                            Upgrade your plan for more features and access to professional tools to grow your business.
                        </div>
                    )}
                </div>

                <div className="lg:col-span-2 glass-card rounded-3xl p-8 border border-border/10">
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                            <BarChart3 className="w-5 h-5 text-blue-400" />
                            <h3 className="text-lg font-bold text-foreground">Last 30 Days Activity</h3>
                        </div>
                        <div className="text-xs text-foreground/65">Credit Consumption</div>
                    </div>

                    <div className="h-[200px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={chartData}>
                                <defs>
                                    <linearGradient id="colorCredits" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                                <XAxis dataKey="date" stroke="#ffffff40" fontSize={10} tickLine={false} axisLine={false} />
                                <YAxis stroke="#ffffff40" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
                                <Tooltip
                                    contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #1e293b", borderRadius: "12px" }}
                                    itemStyle={{ color: "#fff" }}
                                />
                                <Area type="monotone" dataKey="credits" stroke="#3b82f6" strokeWidth={2} fillOpacity={1} fill="url(#colorCredits)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            <div className="glass-card rounded-3xl p-8 border border-border/10">
                <div className="flex items-center gap-3 mb-8">
                    <ArrowUpRight className="w-5 h-5 text-emerald-400" />
                    <h3 className="text-xl font-bold text-foreground">Upgrade Plan</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {Object.entries(PLANS).map(([tier, plan]) => {
                        const isActive = userProfile?.subscriptionTier === tier;
                        return (
                            <button
                                key={tier}
                                onClick={() => handleCheckout(tier)}
                                disabled={isActive}
                                className={cn(
                                    "group relative p-6 rounded-2xl border text-left transition-all duration-300 hover:scale-[1.02]",
                                    isActive
                                        ? "bg-primary/10 border-primary ring-1 ring-primary/50 cursor-default"
                                        : "bg-muted/20 border-border/10 hover:bg-muted/40 hover:border-border/20"
                                )}
                            >
                                {isActive && (
                                    <div className="absolute top-4 right-4">
                                        <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center">
                                            <Check className="w-3 h-3 text-foreground" />
                                        </div>
                                    </div>
                                )}
                                <div className="text-xs font-bold uppercase tracking-widest text-foreground/65 mb-2">{plan.name}</div>
                                <div className="text-2xl font-black text-foreground mb-4">
                                    {plan.credits} <span className="text-sm font-normal text-foreground/65">credits</span>
                                </div>

                                <div className="space-y-2 mb-6">
                                    <div className="flex items-center gap-2 text-xs text-foreground/60">
                                        <Check className="w-3 h-3 text-emerald-400" />
                                        <span>Access to all features</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-xs text-foreground/60">
                                        <Check className="w-3 h-3 text-emerald-400" />
                                        <span>24/7 priority support</span>
                                    </div>
                                </div>

                                <div
                                    className={cn(
                                        "w-full py-2 rounded-lg text-xs font-bold text-center transition-colors",
                                        isActive ? "text-primary bg-primary/10" : "text-foreground bg-muted/30 group-hover:group-hover:bg-muted/50"
                                    )}
                                >
                                    {isActive ? "Current Plan" : "Choose & Upgrade"}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="glass-card rounded-3xl p-8 border border-border/10">
                <div className="flex items-center gap-3 mb-6">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center">
                        <BarChart3 className="w-5 h-5 text-purple-400" />
                    </div>
                    <div>
                        <h3 className="text-xl font-bold text-foreground">Credit Activity</h3>
                        <p className="text-sm text-foreground/65">Recent activity on your account</p>
                    </div>
                </div>

                <UsageHistoryTable transactions={transactions} />
            </div>
        </div>
    );
}
