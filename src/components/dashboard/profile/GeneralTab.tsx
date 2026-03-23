"use client";

import { useState, useEffect, type FormEvent } from "react";
import { User, Mail, CheckCircle2, AlertCircle, Shield } from "lucide-react";
import { cn } from "@/lib/utils";

interface GeneralTabProps {
    userProfile: any;
    onUpdate: () => void;
}

export default function GeneralTab({ userProfile, onUpdate }: GeneralTabProps) {
    const [name, setName] = useState(userProfile?.name || "");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        if (userProfile?.name) {
            setName(userProfile.name);
        }
    }, [userProfile]);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setLoading(true);
        setError("");
        setSuccess("");

        try {
            const res = await fetch("/api/account/profile", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name }),
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Profile could not be updated.");
            }

            setSuccess("Profile updated successfully.");
            onUpdate();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 glass-card rounded-3xl p-8 border border-border/10 space-y-8">
                <div className="flex items-center gap-4 border-b border-border/5 pb-6">
                    <div className="w-12 h-12 rounded-2xl bg-primary/20 flex items-center justify-center text-primary">
                        <User className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="text-xl font-bold text-foreground">Personal Information</h3>
                        <p className="text-sm text-foreground/70">Manage your account details here.</p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <label className="text-xs uppercase tracking-widest text-foreground/65 font-bold ml-1">Full Name</label>
                            <input
                                type="text"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder="Full Name"
                                className="w-full h-12 rounded-2xl bg-black/25 border border-border/15 px-3 text-sm text-foreground placeholder:text-foreground/45 focus:outline-none focus:border-primary transition-all"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs uppercase tracking-widest text-foreground/65 font-bold ml-1">Email Address</label>
                            <div className="relative">
                                <input
                                    type="email"
                                    value={userProfile?.email || ""}
                                    disabled
                                    className="w-full h-12 rounded-2xl bg-black/25 border border-border/15 px-3 text-sm text-foreground/70 cursor-not-allowed"
                                />
                                <div className="absolute right-4 top-1/2 -translate-y-1/2">
                                    {userProfile?.emailVerified ? (
                                        <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                                    ) : (
                                        <AlertCircle className="w-5 h-5 text-yellow-500" />
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 bg-muted/20 p-4 rounded-2xl border border-border/5">
                        <div className="p-2 bg-muted/30 rounded-lg">
                            <Mail className="w-4 h-4 text-foreground/60" />
                        </div>
                        <div className="flex-1">
                            <p className="text-sm text-foreground/80">Email Status</p>
                            <p className={cn("text-xs font-bold", userProfile?.emailVerified ? "text-emerald-400" : "text-yellow-400")}>
                                {userProfile?.emailVerified ? "Your account is verified." : "Please verify your email address."}
                            </p>
                        </div>
                    </div>

                    {error && (
                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-sm flex items-center gap-2">
                            <AlertCircle className="w-4 h-4" />
                            {error}
                        </div>
                    )}

                    {success && (
                        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-400 text-sm flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4" />
                            {success}
                        </div>
                    )}

                    <div className="flex justify-end pt-4 border-t border-border/5">
                        <button
                            type="submit"
                            disabled={loading}
                            className="px-8 py-4 bg-primary text-foreground rounded-2xl text-sm font-bold hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-primary/20"
                        >
                            {loading ? "Saving..." : "Save Changes"}
                        </button>
                    </div>
                </form>
            </div>

            <div className="glass-card rounded-3xl p-8 border border-border/10 h-fit">
                <div className="flex items-center gap-3 mb-6">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/20 flex items-center justify-center text-blue-400">
                        <Shield className="w-5 h-5" />
                    </div>
                    <h3 className="text-lg font-bold text-foreground">Account Security</h3>
                </div>
                <p className="text-sm text-foreground/60 mb-6 leading-relaxed">
                    Your account security matters. You can manage your password and 2FA settings from the <b>Security</b> tab.
                </p>

                <div className="space-y-4">
                    <div className="flex items-center justify-between text-sm py-2 border-b border-border/5">
                        <span className="text-foreground/65">Last Sign-In</span>
                        <span className="text-foreground font-mono">
                            {userProfile?.lastLoginAt ? new Date(userProfile.lastLoginAt).toLocaleDateString("en-US") : "-"}
                        </span>
                    </div>
                    <div className="flex items-center justify-between text-sm py-2 border-b border-border/5">
                        <span className="text-foreground/65">Created At</span>
                        <span className="text-foreground font-mono">
                            {userProfile?.createdAt ? new Date(userProfile.createdAt).toLocaleDateString("en-US") : "-"}
                        </span>
                    </div>
                    <div className="flex items-center justify-between text-sm py-2 border-b border-border/5">
                        <span className="text-foreground/65">IP Address</span>
                        <span className="text-foreground font-mono">{userProfile?.lastLoginIp || "-"}</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
