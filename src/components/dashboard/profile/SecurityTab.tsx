"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Mail, LogOut, Smartphone, Lock, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "next-auth/react";

interface SecurityTabProps {
    userProfile: any;
    onUpdate: () => void;
}

export default function SecurityTab({ userProfile, onUpdate }: SecurityTabProps) {
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [passwordLoading, setPasswordLoading] = useState(false);
    const [passwordError, setPasswordError] = useState("");
    const [passwordSuccess, setPasswordSuccess] = useState("");

    const [email2faLoading, setEmail2faLoading] = useState(false);

    const [totpSetup, setTotpSetup] = useState<any>(null);
    const [totpCode, setTotpCode] = useState("");
    const [totpLoading, setTotpLoading] = useState(false);
    const [totpError, setTotpError] = useState("");

    const [deleteConfirm, setDeleteConfirm] = useState("");
    const [deletePassword, setDeletePassword] = useState("");
    const [deleteCode, setDeleteCode] = useState("");
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [deleteError, setDeleteError] = useState("");

    const handlePasswordChange = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (newPassword !== confirmPassword) {
            setPasswordError("New passwords do not match.");
            return;
        }

        setPasswordLoading(true);
        setPasswordError("");
        setPasswordSuccess("");

        try {
            const res = await fetch("/api/account/password", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ currentPassword, newPassword }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            setPasswordSuccess("Your password was updated successfully.");
            setCurrentPassword("");
            setNewPassword("");
            setConfirmPassword("");
        } catch (err: any) {
            setPasswordError(err.message);
        } finally {
            setPasswordLoading(false);
        }
    };

    const handleToggleEmail2fa = async () => {
        setEmail2faLoading(true);
        try {
            const res = await fetch("/api/account/2fa/email", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ enabled: !userProfile?.twoFactorEnabled }),
            });
            if (!res.ok) throw new Error("Action failed.");
            onUpdate();
        } catch (error) {
            console.error(error);
        } finally {
            setEmail2faLoading(false);
        }
    };

    const handleTotpSetup = async () => {
        setTotpLoading(true);
        try {
            const res = await fetch("/api/account/2fa/totp/setup", { method: "POST" });
            const data = await res.json();
            if (data.qrDataUrl) setTotpSetup(data);
        } catch (error) {
            console.error(error);
        } finally {
            setTotpLoading(false);
        }
    };

    const handleTotpVerify = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setTotpLoading(true);
        setTotpError("");
        try {
            const res = await fetch("/api/account/2fa/totp/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: totpCode, secret: totpSetup.secret }),
            });

            if (!res.ok) throw new Error("Verification failed. Check the code.");

            setTotpSetup(null);
            setTotpCode("");
            onUpdate();
        } catch (err: any) {
            setTotpError(err.message);
        } finally {
            setTotpLoading(false);
        }
    };

    const handleTotpDisable = async () => {
        if (!confirm("Are you sure you want to disable the authenticator app?")) return;
        setTotpLoading(true);
        try {
            await fetch("/api/account/2fa/totp/disable", { method: "POST" });
            onUpdate();
        } catch (error) {
            console.error(error);
        } finally {
            setTotpLoading(false);
        }
    };

    const handleAccountDelete = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (deleteConfirm !== "DELETE") {
            setDeleteError("The confirmation text did not match.");
            return;
        }

        setDeleteLoading(true);
        setDeleteError("");

        try {
            const res = await fetch("/api/account/delete", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    password: deletePassword,
                    code: deleteCode,
                }),
            });

            if (!res.ok) {
                const data = await res.json();
                if (res.status === 403 && data.requires2fa) {
                    setDeleteError("A 2FA code is required for security.");
                    return;
                }
                throw new Error(data.error || "The account could not be deleted.");
            }

            void signOut({ callbackUrl: "/auth/signin", redirect: true }).then(() => {
                window.location.replace("/auth/signin");
            });
        } catch (err: any) {
            setDeleteError(err.message);
        } finally {
            setDeleteLoading(false);
        }
    };

    return (
        <div className="space-y-8">
            <div className="glass-card rounded-3xl p-8 border border-border/10">
                <div className="flex items-center gap-4 mb-6">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary">
                        <KeyRound className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="text-xl font-bold text-foreground">Change Password</h3>
                        <p className="text-sm text-foreground/70">It is recommended to update your password regularly.</p>
                    </div>
                </div>

                <form onSubmit={handlePasswordChange} className="space-y-4 max-w-xl">
                    <input
                        type="password"
                        placeholder="Current Password"
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        className="w-full h-12 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-4">
                        <input
                            type="password"
                            placeholder="New Password"
                            value={newPassword}
                            onChange={(event) => setNewPassword(event.target.value)}
                            className="w-full h-12 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                        />
                        <input
                            type="password"
                            placeholder="Confirm New Password"
                            value={confirmPassword}
                            onChange={(event) => setConfirmPassword(event.target.value)}
                            className="w-full h-12 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                        />
                    </div>

                    {passwordError && <p className="text-red-400 text-sm">{passwordError}</p>}
                    {passwordSuccess && <p className="text-emerald-400 text-sm">{passwordSuccess}</p>}

                    <button
                        type="submit"
                        disabled={passwordLoading}
                        className="px-6 py-3 bg-muted/30 hover:bg-muted/50 text-foreground rounded-xl font-bold transition-all disabled:opacity-50"
                    >
                        {passwordLoading ? "Updating..." : "Update Password"}
                    </button>
                </form>
            </div>

            <div className="glass-card rounded-3xl p-8 border border-border/10">
                <div className="flex items-center gap-4 mb-8">
                    <div className="p-3 bg-emerald-500/10 rounded-xl text-emerald-400">
                        <Smartphone className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="text-xl font-bold text-foreground">Two-Factor Authentication (2FA)</h3>
                        <p className="text-sm text-foreground/70">Protect your account with an extra layer of security.</p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="p-6 rounded-2xl border border-border/5 bg-muted/20 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center gap-3 mb-2">
                                <Mail className="w-5 h-5 text-foreground/60" />
                                <h4 className="font-bold text-foreground">Email Verification</h4>
                            </div>
                            <p className="text-xs text-foreground/65 mb-6 group-hover:text-foreground/60 transition-colors">
                                You must enter the code sent to your email when signing in.
                            </p>
                        </div>
                        <div className="flex items-center justify-between mt-auto">
                            <span className={cn("text-xs font-bold uppercase", userProfile?.twoFactorEnabled ? "text-emerald-400" : "text-foreground/55")}>
                                {userProfile?.twoFactorEnabled ? "Active" : "Inactive"}
                            </span>
                            <button
                                onClick={handleToggleEmail2fa}
                                disabled={email2faLoading}
                                className={cn(
                                    "px-4 py-2 rounded-lg text-xs font-bold ring-1 transition-all",
                                    userProfile?.twoFactorEnabled
                                        ? "bg-emerald-500/10 ring-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20"
                                        : "bg-muted/30 ring-border/40 text-foreground hover:bg-muted/50"
                                )}
                            >
                                {userProfile?.twoFactorEnabled ? "Disable" : "Enable"}
                            </button>
                        </div>
                    </div>

                    <div className="p-6 rounded-2xl border border-border/5 bg-muted/20 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center gap-3 mb-2">
                                <Lock className="w-5 h-5 text-foreground/60" />
                                <h4 className="font-bold text-foreground">Authenticator App</h4>
                            </div>
                            <p className="text-xs text-foreground/65 mb-6">
                                Generate codes with apps like Google Authenticator or Authy.
                            </p>
                        </div>

                        {!totpSetup ? (
                            <div className="flex items-center justify-between mt-auto">
                                <span className={cn("text-xs font-bold uppercase", userProfile?.totpEnabled ? "text-emerald-400" : "text-foreground/55")}>
                                    {userProfile?.totpEnabled ? "Active" : "Inactive"}
                                </span>
                                <button
                                    onClick={userProfile?.totpEnabled ? handleTotpDisable : handleTotpSetup}
                                    disabled={totpLoading}
                                    className={cn(
                                        "px-4 py-2 rounded-lg text-xs font-bold ring-1 transition-all",
                                        userProfile?.totpEnabled
                                            ? "bg-red-500/10 ring-red-500/30 text-red-400 hover:bg-red-500/20"
                                            : "bg-muted/30 ring-border/40 text-foreground hover:bg-muted/50"
                                    )}
                                >
                                    {userProfile?.totpEnabled ? "Remove" : "Set Up"}
                                </button>
                            </div>
                        ) : (
                            <div className="mt-4 animate-in theme-dark fade-in zoom-in-95 duration-200">
                                <div className="bg-foreground p-2 rounded-xl w-fit mb-4">
                                    <img src={totpSetup.qrDataUrl} alt="QR" className="w-24 h-24" />
                                </div>
                                <form onSubmit={handleTotpVerify} className="flex gap-2">
                                    <input
                                        className="w-full bg-muted/30 text-foreground text-center tracking-[0.5em] text-sm rounded-lg border border-border/10 focus:border-primary focus:outline-none"
                                        placeholder="000000"
                                        maxLength={6}
                                        value={totpCode}
                                        onChange={(event) => setTotpCode(event.target.value)}
                                    />
                                    <button type="submit" className="px-3 bg-primary text-foreground rounded-lg text-xs font-bold">
                                        Confirm
                                    </button>
                                </form>
                                {totpError && <p className="text-red-400 text-[10px] mt-2">{totpError}</p>}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="glass-card rounded-3xl p-8 border border-red-500/20 bg-red-500/5">
                <div className="flex items-center gap-4 mb-6">
                    <div className="p-3 bg-red-500/10 rounded-xl text-red-500">
                        <LogOut className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="text-xl font-bold text-foreground">Delete Account</h3>
                        <p className="text-sm text-red-200/60">This action cannot be undone and will permanently remove all of your data.</p>
                    </div>
                </div>

                <form onSubmit={handleAccountDelete} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                    <div className="space-y-2">
                        <label className="text-xs uppercase font-bold text-red-300/50">Type "DELETE" to confirm</label>
                        <input
                            className="w-full bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-foreground placeholder:text-red-300/60 focus:outline-none focus:border-red-500/50"
                            placeholder="DELETE"
                            value={deleteConfirm}
                            onChange={(event) => setDeleteConfirm(event.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs uppercase font-bold text-red-300/50">Current Password</label>
                        <input
                            type="password"
                            className="w-full bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-foreground placeholder:text-red-300/60 focus:outline-none focus:border-red-500/50"
                            placeholder="........"
                            value={deletePassword}
                            onChange={(event) => setDeletePassword(event.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs uppercase font-bold text-red-300/50">2FA Code (optional)</label>
                        <input
                            className="w-full bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3 text-foreground placeholder:text-red-300/60 focus:outline-none focus:border-red-500/50"
                            placeholder="123456"
                            value={deleteCode}
                            onChange={(event) => setDeleteCode(event.target.value)}
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={deleteLoading || deleteConfirm !== "DELETE"}
                        className="w-full md:w-auto px-6 py-3 bg-red-600 hover:bg-red-700 text-foreground font-bold rounded-xl disabled:opacity-50 transition-all"
                    >
                        {deleteLoading ? "Deleting..." : "Delete Account"}
                    </button>
                </form>
                {deleteError && (
                    <p className="mt-4 text-red-400 text-sm flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" /> {deleteError}
                    </p>
                )}
            </div>
        </div>
    );
}
