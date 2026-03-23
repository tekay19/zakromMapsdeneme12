"use client";

import {
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  AlertTriangle,
  Check,
  CreditCard,
  ExternalLink,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  User,
  Zap,
} from "lucide-react";
import {
  useDashboardData,
  type DashboardCreditSummary,
} from "@/components/dashboard/DashboardDataProvider";
import { UserStepUpDialog } from "@/components/auth/UserStepUpDialog";
import { DASHBOARD_PANEL_SYNC_EVENT } from "@/lib/panel-sync";
import { PLANS, type SubscriptionTier, resolveSubscriptionTier } from "@/lib/plans";
import { cn } from "@/lib/utils";
import {
  dashboardCheckoutRequest,
  dashboardPortalRequest,
  dashboardTopupRequest,
} from "@/app/dashboard/dashboard-api";
import {
  AccountApiError,
  AccountStepUpRequiredError,
  type AccountStepUpChallenge,
  type AccountStepUpSubmission,
  type AccountProfile,
  type SettingsTab,
  type TotpSetupPayload,
  buildSettingsTabUrl,
  changeAccountPassword,
  disableTotp,
  fetchAccountProfile,
  normalizeApiMessage,
  requestAccountDeletion,
  requestEmailChange,
  regenerateRecoveryCodes,
  resolveInitialSettingsTab,
  setEmailTwoFactor,
  setupTotp,
  updateAccountName,
  verifyTotpCode,
} from "./account-api";
import { RefundsPanel } from "./RefundsPanel";

type CreditSummary = DashboardCreditSummary;

const TOPUP_PACKS = [
  { id: "pack_1000" as const, credits: 1000, label: "1,000 Credits" },
  { id: "pack_5000" as const, credits: 5000, label: "5,000 Credits" },
  { id: "pack_20000" as const, credits: 20000, label: "20,000 Credits" },
];

const TAB_ITEMS: Array<{ id: SettingsTab; label: string; icon: ComponentType<{ className?: string }> }> = [
  { id: "general", label: "General", icon: User },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "billing", label: "Billing", icon: CreditCard },
];

function toErrorMessage(error: unknown, fallback: string) {
  if (error instanceof AccountApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function SettingsClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialTab = useMemo<SettingsTab>(() => resolveInitialSettingsTab(searchParams), [searchParams]);

  const { getCreditSummary, invalidate } = useDashboardData();
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [bootLoading, setBootLoading] = useState(true);

  const [summary, setSummary] = useState<CreditSummary | null>(null);
  const [billingLoading, setBillingLoading] = useState(true);
  const [commerceBusy, setCommerceBusy] = useState<string | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameNotice, setNameNotice] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailChangeBusy, setEmailChangeBusy] = useState(false);
  const [emailChangeNeedsOtp, setEmailChangeNeedsOtp] = useState(false);
  const [emailChangeMethods, setEmailChangeMethods] = useState<Array<"email" | "totp" | "recovery_code">>([]);
  const [emailChangeError, setEmailChangeError] = useState<string | null>(null);
  const [emailChangeNotice, setEmailChangeNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const [email2faBusy, setEmail2faBusy] = useState(false);
  const [email2faError, setEmail2faError] = useState<string | null>(null);
  const [email2faNotice, setEmail2faNotice] = useState<string | null>(null);

  const [totpSetupState, setTotpSetupState] = useState<TotpSetupPayload | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpNotice, setTotpNotice] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [confirmDisableTotp, setConfirmDisableTotp] = useState(false);

  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteOtp, setDeleteOtp] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteNeedsOtp, setDeleteNeedsOtp] = useState(false);
  const [deleteMethods, setDeleteMethods] = useState<Array<"email" | "totp" | "recovery_code">>([]);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  const [stepUpChallenge, setStepUpChallenge] = useState<AccountStepUpChallenge | null>(null);
  const [stepUpTitle, setStepUpTitle] = useState("");
  const [stepUpDescription, setStepUpDescription] = useState("");
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [stepUpHandler, setStepUpHandler] = useState<((payload: AccountStepUpSubmission) => Promise<void>) | null>(null);

  const refreshBilling = useCallback(
    async (force = false) => {
      setBillingLoading(true);
      try {
        const nextSummary = await getCreditSummary({ force });
        setSummary(nextSummary);
      } finally {
        setBillingLoading(false);
      }
    },
    [getCreditSummary]
  );

  const refreshProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const nextProfile = await fetchAccountProfile();
      setProfile(nextProfile);
    } catch (error) {
      setProfileError(toErrorMessage(error, "Account details could not be loaded."));
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setBootLoading(true);
      await Promise.all([
        refreshBilling().catch((error) => {
          if (!cancelled) {
            setBillingError(toErrorMessage(error, "Billing details could not be loaded."));
          }
        }),
        refreshProfile(),
      ]);

      if (!cancelled) {
        setBootLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshBilling, refreshProfile]);

  useEffect(() => {
    const handlePanelSync = () => {
      invalidate(["creditSummary", "analyticsSummary"]);
      void refreshBilling(true).catch((error) => {
        setBillingError(toErrorMessage(error, "Billing details could not be refreshed."));
      });
      void refreshProfile();
    };

    window.addEventListener(DASHBOARD_PANEL_SYNC_EVENT, handlePanelSync);
    return () => {
      window.removeEventListener(DASHBOARD_PANEL_SYNC_EVENT, handlePanelSync);
    };
  }, [invalidate, refreshBilling, refreshProfile]);

  useEffect(() => {
    if (profile?.name !== undefined) {
      setName(profile.name || "");
    }
  }, [profile?.name]);

  const setActiveTabWithUrl = useCallback(
    (nextTab: SettingsTab, options?: { history?: "push" | "replace" }) => {
      setActiveTab(nextTab);
      const currentSearch = searchParams.toString();
      const currentUrl = currentSearch ? `${pathname}?${currentSearch}` : pathname;
      const nextUrl = buildSettingsTabUrl(pathname, currentSearch, nextTab);

      if (nextUrl === currentUrl) {
        return;
      }

      if (options?.history === "replace") {
        router.replace(nextUrl, { scroll: false });
        return;
      }

      router.push(nextUrl, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const successParam = searchParams.get("success");
  const canceledParam = searchParams.get("canceled");
  const topupParam = searchParams.get("topup");

  const banner = useMemo(() => {
    if (successParam === "true") return { tone: "success" as const, text: "Payment successful. Your plan has been updated." };
    if (canceledParam === "true") return { tone: "warn" as const, text: "Payment was canceled." };
    if (topupParam === "success") return { tone: "success" as const, text: "Top-up successful. Your balance has been updated." };
    if (topupParam === "canceled") return { tone: "warn" as const, text: "Top-up was canceled." };
    return null;
  }, [canceledParam, successParam, topupParam]);

  useEffect(() => {
    if (!banner) return;
    setActiveTabWithUrl("billing", { history: "replace" });
    invalidate(["creditSummary"]);
    refreshBilling(true).catch((error) => {
      setBillingError(toErrorMessage(error, "Billing details could not be refreshed."));
    });
  }, [banner, invalidate, refreshBilling, setActiveTabWithUrl]);

  const openStepUpDialog = useCallback(
    (
      error: AccountStepUpRequiredError,
      options: {
        title: string;
        description: string;
        run: (payload: AccountStepUpSubmission) => Promise<void>;
      }
    ) => {
      setStepUpChallenge(error.challenge);
      setStepUpTitle(options.title);
      setStepUpDescription(options.description);
      setStepUpError(null);
      setStepUpHandler(() => options.run);
    },
    []
  );

  const closeStepUpDialog = useCallback(() => {
    if (stepUpBusy) return;
    setStepUpChallenge(null);
    setStepUpTitle("");
    setStepUpDescription("");
    setStepUpError(null);
    setStepUpHandler(null);
  }, [stepUpBusy]);

  const submitStepUpDialog = useCallback(
    async (payload: AccountStepUpSubmission) => {
      if (!stepUpHandler) return;
      setStepUpBusy(true);
      setStepUpError(null);

      try {
        await stepUpHandler(payload);
        setStepUpChallenge(null);
        setStepUpTitle("");
        setStepUpDescription("");
        setStepUpHandler(null);
      } catch (error) {
        if (error instanceof AccountStepUpRequiredError) {
          setStepUpChallenge(error.challenge);
          setStepUpError(error.message);
          return;
        }
        setStepUpError(toErrorMessage(error, "Additional verification failed."));
      } finally {
        setStepUpBusy(false);
      }
    },
    [stepUpHandler]
  );

  const tier = resolveSubscriptionTier(summary?.subscriptionTier) as SubscriptionTier;
  const plan = PLANS[tier] || PLANS.FREE;
  const credits = summary?.currentCredits ?? 0;

  const progress = useMemo(() => {
    const denom = Math.max(1, plan.credits);
    return Math.max(0, Math.min(1, credits / denom));
  }, [credits, plan.credits]);

  const handleTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
      let nextIndex = index;
      if (event.key === "ArrowRight") {
        nextIndex = (index + 1) % TAB_ITEMS.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (index - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = TAB_ITEMS.length - 1;
      } else {
        return;
      }

      event.preventDefault();
      const nextTab = TAB_ITEMS[nextIndex];
      tabButtonRefs.current[nextIndex]?.focus();
      if (nextTab) {
        setActiveTabWithUrl(nextTab.id);
      }
    },
    [setActiveTabWithUrl, tabButtonRefs]
  );

  const handlePlan = async (nextTier: SubscriptionTier) => {
    setBillingError(null);
    setCommerceBusy(`plan:${nextTier}`);
    try {
      const res = await dashboardCheckoutRequest(nextTier);
      if (res?.url) {
        invalidate(["creditSummary", "analyticsSummary"]);
        window.location.href = res.url;
      }
    } catch (error) {
      setBillingError(toErrorMessage(error, "Payment could not be started."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handlePortal = async () => {
    setBillingError(null);
    setCommerceBusy("portal");
    try {
      const res = await dashboardPortalRequest();
      if (res?.url) {
        window.location.href = res.url;
        return;
      }
      setBillingError(normalizeApiMessage(res, "Portal could not be opened."));
    } catch (error) {
      setBillingError(toErrorMessage(error, "Portal could not be opened."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handleTopup = async (packId: (typeof TOPUP_PACKS)[number]["id"]) => {
    setBillingError(null);
    setCommerceBusy(`topup:${packId}`);
    try {
      const res = await dashboardTopupRequest(packId);
      if (res?.url) {
        invalidate(["creditSummary", "analyticsSummary"]);
        window.location.href = res.url;
      }
    } catch (error) {
      setBillingError(toErrorMessage(error, "Top-up could not be started."));
    } finally {
      setCommerceBusy(null);
    }
  };

  const handleNameSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameBusy(true);
    setNameError(null);
    setNameNotice(null);

    try {
      await updateAccountName(name);
      await refreshProfile();
      setNameNotice("Profile updated.");
    } catch (error) {
      setNameError(toErrorMessage(error, "Profile could not be updated."));
    } finally {
      setNameBusy(false);
    }
  };

  const handleEmailChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEmailChangeBusy(true);
    setEmailChangeError(null);
    setEmailChangeNotice(null);

    if (!newEmail.trim()) {
      setEmailChangeError("A new email address is required.");
      setEmailChangeBusy(false);
      return;
    }

    try {
      const result = await requestEmailChange({
        newEmail: newEmail.trim(),
        password: profile?.hasPassword ? emailPassword : undefined,
        otp: !profile?.hasPassword ? emailOtp : undefined,
      });

      if (result.requiresTwoFactor) {
        setEmailChangeNeedsOtp(true);
        setEmailChangeMethods(result.methods);
        setEmailChangeNotice(result.message);
        return;
      }

      setEmailChangeNeedsOtp(false);
      setEmailChangeMethods([]);
      setEmailOtp("");
      setEmailPassword("");
      setEmailChangeNotice(result.message);
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Email Change",
          description: "Verify your identity one more time before requesting a new email address.",
          run: async (stepUp) => {
            const result = await requestEmailChange({
              newEmail: newEmail.trim(),
              password: profile?.hasPassword ? emailPassword : undefined,
              otp: !profile?.hasPassword ? emailOtp : undefined,
              stepUp,
            });
            setEmailChangeNeedsOtp(Boolean(result.requiresTwoFactor));
            setEmailChangeMethods(result.methods.filter((method): method is "email" | "totp" => method !== "recovery_code"));
            setEmailOtp("");
            setEmailPassword("");
            setEmailChangeNotice(result.message);
          },
        });
      } else {
      setEmailChangeError(toErrorMessage(error, "Email change failed."));
      }
    } finally {
      setEmailChangeBusy(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordNotice(null);

    if (nextPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      setPasswordBusy(false);
      return;
    }

    if (profile?.hasPassword && !currentPassword) {
      setPasswordError("Current password is required.");
      setPasswordBusy(false);
      return;
    }

    try {
      await changeAccountPassword(currentPassword, nextPassword);
      setCurrentPassword("");
      setNextPassword("");
      setConfirmPassword("");
      setPasswordNotice("Your password has been updated successfully.");
      await refreshProfile();
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Password Change",
          description: "Complete additional verification before updating your password.",
          run: async (stepUp) => {
            await changeAccountPassword(currentPassword, nextPassword, stepUp);
            setCurrentPassword("");
            setNextPassword("");
            setConfirmPassword("");
            setPasswordNotice("Your password has been updated successfully.");
            await refreshProfile();
          },
        });
      } else {
        setPasswordError(toErrorMessage(error, "Password could not be updated."));
      }
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleToggleEmail2fa = async () => {
    if (!profile) return;

    setEmail2faBusy(true);
    setEmail2faError(null);
    setEmail2faNotice(null);

    try {
      await setEmailTwoFactor(!profile.twoFactorEmailEnabled);
      await refreshProfile();
      setEmail2faNotice(profile.twoFactorEmailEnabled ? "Email 2FA was disabled." : "Email 2FA was enabled.");
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify 2FA Change",
          description: "Additional verification is required to change the email-based second factor.",
          run: async (stepUp) => {
            await setEmailTwoFactor(!profile.twoFactorEmailEnabled, stepUp);
            await refreshProfile();
            setEmail2faNotice(
              profile.twoFactorEmailEnabled ? "Email 2FA was disabled." : "Email 2FA was enabled."
            );
          },
        });
      } else {
        setEmail2faError(toErrorMessage(error, "Email 2FA could not be updated."));
      }
    } finally {
      setEmail2faBusy(false);
    }
  };

  const handleTotpSetup = async () => {
    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);
    setConfirmDisableTotp(false);

    try {
      const payload = await setupTotp();
      setTotpSetupState(payload);
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Authenticator Setup",
          description: "Complete additional verification before connecting a new authenticator device.",
          run: async (stepUp) => {
            const payload = await setupTotp(stepUp);
            setTotpSetupState(payload);
          },
        });
      } else {
        setTotpError(toErrorMessage(error, "Authenticator setup could not be started."));
      }
    } finally {
      setTotpBusy(false);
    }
  };

  const handleTotpVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!totpSetupState) return;

    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);

    try {
      const nextRecoveryCodes = await verifyTotpCode(totpSetupState.secret ?? "", totpCode);
      setTotpSetupState(null);
      setTotpCode("");
      setRecoveryCodes(nextRecoveryCodes);
      setTotpNotice("Authenticator enabled.");
      await refreshProfile();
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Authenticator Activation",
          description: "Complete additional verification before enabling the authenticator.",
          run: async (stepUp) => {
            const nextRecoveryCodes = await verifyTotpCode(totpSetupState.secret ?? "", totpCode, stepUp);
            setTotpSetupState(null);
            setTotpCode("");
            setRecoveryCodes(nextRecoveryCodes);
            setTotpNotice("Authenticator enabled.");
            await refreshProfile();
          },
        });
      } else {
        setTotpError(toErrorMessage(error, "Authenticator code could not be verified."));
      }
    } finally {
      setTotpBusy(false);
    }
  };

  const handleTotpDisable = async () => {
    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);

    try {
      await disableTotp();
      setConfirmDisableTotp(false);
      setRecoveryCodes([]);
      setTotpNotice("Authenticator disabled.");
      await refreshProfile();
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Authenticator Disable",
          description: "Additional verification is required to disable the authenticator second factor.",
          run: async (stepUp) => {
            await disableTotp(stepUp);
            setConfirmDisableTotp(false);
            setRecoveryCodes([]);
            setTotpNotice("Authenticator disabled.");
            await refreshProfile();
          },
        });
      } else {
        setTotpError(toErrorMessage(error, "Authenticator could not be disabled."));
      }
    } finally {
      setTotpBusy(false);
    }
  };

  const handleRegenerateRecoveryCodes = async () => {
    setTotpBusy(true);
    setTotpError(null);
    setTotpNotice(null);

    try {
      const nextRecoveryCodes = await regenerateRecoveryCodes();
      setRecoveryCodes(nextRecoveryCodes);
      setTotpNotice("Recovery codes regenerated.");
      await refreshProfile();
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Recovery Code Refresh",
          description: "Complete additional verification before generating a new recovery code set.",
          run: async (stepUp) => {
            const nextRecoveryCodes = await regenerateRecoveryCodes(stepUp);
            setRecoveryCodes(nextRecoveryCodes);
            setTotpNotice("Recovery codes regenerated.");
            await refreshProfile();
          },
        });
      } else {
        setTotpError(toErrorMessage(error, "Recovery codes could not be regenerated."));
      }
    } finally {
      setTotpBusy(false);
    }
  };

  const handleDeleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDeleteBusy(true);
    setDeleteError(null);
    setDeleteNotice(null);

    if (deleteConfirmText !== "DELETE") {
      setDeleteError('You must type "DELETE" as the confirmation text.');
      setDeleteBusy(false);
      return;
    }

    try {
      const result = await requestAccountDeletion({
        confirm: deleteConfirmText,
        password: profile?.hasPassword ? deletePassword : undefined,
        otp: !profile?.hasPassword ? deleteOtp : undefined,
      });

      if (result.requiresTwoFactor) {
        setDeleteNeedsOtp(true);
        setDeleteMethods(result.methods);
        setDeleteNotice(result.message);
        return;
      }

      await signOut({ callbackUrl: "/" });
    } catch (error) {
      if (error instanceof AccountStepUpRequiredError) {
        openStepUpDialog(error, {
          title: "Verify Account Deletion",
          description: "Verify your identity one last time for this irreversible action.",
          run: async (stepUp) => {
            const result = await requestAccountDeletion({
              confirm: deleteConfirmText,
              password: profile?.hasPassword ? deletePassword : undefined,
              otp: !profile?.hasPassword ? deleteOtp : undefined,
              stepUp,
            });
            if (!result.requiresTwoFactor) {
              await signOut({ callbackUrl: "/" });
            }
          },
        });
      } else {
        setDeleteError(toErrorMessage(error, "Account could not be deleted."));
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  if (bootLoading) {
    return (
      <div className="h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-foreground to-gray-400 bg-clip-text text-transparent">
            Settings
          </h1>
          <p className="text-muted-foreground mt-1">Manage your account, security, and billing settings.</p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all"
          >
            <Zap className="w-4 h-4" /> Back to Discovery
          </Link>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Settings tabs"
        className="flex items-center gap-2 p-1.5 bg-card/60 rounded-2xl border border-border/10 w-fit backdrop-blur-md"
      >
        {TAB_ITEMS.map((tab) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabButtonRefs.current[TAB_ITEMS.findIndex((item) => item.id === tab.id)] = node;
            }}
            id={`settings-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls={`settings-panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => setActiveTabWithUrl(tab.id)}
            onKeyDown={(event) => handleTabKeyDown(event, TAB_ITEMS.findIndex((item) => item.id === tab.id))}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all",
              activeTab === tab.id
                ? "bg-primary text-primary-foreground shadow-lg shadow-primary/25"
                : "text-foreground/60 hover:text-foreground hover:bg-muted/30"
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {banner ? (
        <div
          className={cn(
            "rounded-2xl border px-4 py-3 text-sm",
            banner.tone === "success"
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
              : "border-yellow-500/20 bg-yellow-500/10 text-yellow-200"
          )}
        >
          {banner.text}
        </div>
      ) : null}

      {profileError ? (
        <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {profileError}
        </div>
      ) : null}

      {activeTab === "general" && (
        <div id="settings-panel-general" role="tabpanel" aria-labelledby="settings-tab-general" className="space-y-6">
          <div className="bg-card border border-border/10 rounded-2xl p-6">
            <h2 className="text-lg font-bold text-foreground mb-4">General Profile</h2>

            <form onSubmit={handleNameSave} className="space-y-4 max-w-2xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">Full Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="Full name"
                  />
                </div>

                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">Email</label>
                  <input
                    type="email"
                    value={profile?.email || ""}
                    disabled
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-foreground/70">
                <div>Created At: <span className="text-foreground/80">{formatDate(profile?.createdAt || null)}</span></div>
                <div>Last Sign-In: <span className="text-foreground/80">{formatDate(profile?.lastLoginAt || null)}</span></div>
                <div>Last IP: <span className="text-foreground/80">{profile?.lastLoginIp || "-"}</span></div>
              </div>

              <div className="rounded-2xl border border-border/10 bg-black/20 p-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-foreground">Email Verification</div>
                    <div className="mt-1 text-foreground/65">
                      {profile?.emailVerified
                        ? `Verified: ${formatDate(profile.emailVerified)}`
                        : "Your email address has not been verified yet."}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider",
                      profile?.emailVerified
                        ? "bg-emerald-500/10 text-emerald-300"
                        : "bg-amber-500/10 text-amber-200"
                    )}
                  >
                    {profile?.emailVerified ? "Verified" : "Pending"}
                  </span>
                </div>
              </div>

              {nameError ? <p className="text-sm text-red-400">{nameError}</p> : null}
              {nameNotice ? <p className="text-sm text-emerald-400">{nameNotice}</p> : null}

              <button
                type="submit"
                disabled={nameBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {nameBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save
              </button>
            </form>
          </div>

          <div className="bg-card border border-border/10 rounded-2xl p-6">
            <h2 className="text-lg font-bold text-foreground mb-4">Recent Security Events</h2>
            {profile?.recentSecurityEvents?.length ? (
              <div className="space-y-3">
                {profile.recentSecurityEvents.map((event) => (
                  <div
                    key={event.id}
                    className="rounded-2xl border border-border/10 bg-black/20 px-4 py-3 text-sm text-foreground/75"
                  >
                    <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                      <div className="font-semibold text-foreground">{event.action}</div>
                      <div className="text-xs text-foreground/50">{new Date(event.createdAt).toLocaleString("en-US")}</div>
                    </div>
                    <div className="mt-1 text-xs text-foreground/55">
                      Source IP: {event.ip || "-"}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-border/10 bg-black/20 px-4 py-6 text-sm text-foreground/50">
                No security events yet.
              </div>
            )}
          </div>

          <div className="bg-card border border-border/10 rounded-2xl p-6">
            <h2 className="text-lg font-bold text-foreground mb-2">Change Email</h2>
            <p className="text-sm text-foreground/70 mb-4">
              A verification link will be sent to the new address. Depending on your account type, you may be asked for a password or OTP.
            </p>

            <form onSubmit={handleEmailChange} className="space-y-4 max-w-2xl">
              <div>
                <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">New Email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                  className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                  placeholder="new@example.com"
                />
              </div>

              {profile?.hasPassword ? (
                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">Current Password</label>
                  <input
                    type="password"
                    value={emailPassword}
                    onChange={(event) => setEmailPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              ) : null}

              {!profile?.hasPassword && emailChangeNeedsOtp ? (
                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">
                    OTP Code {emailChangeMethods.length ? `(${emailChangeMethods.join(" + ")})` : ""}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={emailOtp}
                    onChange={(event) => setEmailOtp(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none tracking-[0.3em] text-center"
                    placeholder="000000"
                  />
                </div>
              ) : null}

              {emailChangeError ? <p className="text-sm text-red-400">{emailChangeError}</p> : null}
              {emailChangeNotice ? <p className="text-sm text-emerald-400">{emailChangeNotice}</p> : null}

              <button
                type="submit"
                disabled={emailChangeBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-foreground text-background hover:bg-foreground/85 px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {emailChangeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Update Email
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === "security" && (
        <div id="settings-panel-security" role="tabpanel" aria-labelledby="settings-tab-security" className="space-y-6">
          <div className="bg-card border border-border/10 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Lock className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-foreground">Change Password</h2>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4 max-w-2xl">
              {profile?.hasPassword ? (
                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">Current Password</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-blue-500/20 bg-blue-500/10 px-4 py-3 text-sm text-blue-200">
                  No password is currently set for this account. You can create one now.
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">New Password</label>
                  <input
                    type="password"
                    value={nextPassword}
                    onChange={(event) => setNextPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
                <div>
                  <label className="text-xs text-foreground/65 font-bold uppercase tracking-wider">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-black/25 border border-border/15 px-3 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              </div>

              <p className="text-xs text-foreground/70">Password must be at least 10 characters and include uppercase, lowercase, numbers, and symbols.</p>

              {passwordError ? <p className="text-sm text-red-400">{passwordError}</p> : null}
              {passwordNotice ? <p className="text-sm text-emerald-400">{passwordNotice}</p> : null}

              <button
                type="submit"
                disabled={passwordBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-foreground text-background hover:bg-foreground/85 px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {passwordBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Update Password
              </button>
            </form>
          </div>

          <div className="bg-card border border-border/10 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Smartphone className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-foreground">Two-Factor Authentication (2FA)</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-border/10 bg-muted/20 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Mail className="w-4 h-4 text-foreground/60" />
                  <h3 className="text-sm font-bold text-foreground">Email 2FA</h3>
                </div>
                <p className="text-xs text-foreground/65 mb-4">An email code is required during sign-in.</p>

                <div className="flex items-center justify-between">
                  <span className={cn("text-xs font-bold uppercase", profile?.twoFactorEmailEnabled ? "text-emerald-400" : "text-foreground/55")}>
                    {profile?.twoFactorEmailEnabled ? "Active" : "Inactive"}
                  </span>
                  <button
                    onClick={handleToggleEmail2fa}
                    disabled={email2faBusy || profileLoading}
                    className={cn(
                      "px-3 py-2 rounded-lg text-xs font-bold transition-all",
                      profile?.twoFactorEmailEnabled
                    ? "bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        : "bg-muted/30 text-foreground hover:bg-muted/50"
                    )}
                  >
                    {email2faBusy ? "Processing..." : profile?.twoFactorEmailEnabled ? "Disable" : "Enable"}
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-border/10 bg-muted/20 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Lock className="w-4 h-4 text-foreground/60" />
                  <h3 className="text-sm font-bold text-foreground">Authenticator</h3>
                </div>
                <p className="text-xs text-foreground/65 mb-4">Use with Google Authenticator or similar TOTP apps.</p>

                {!totpSetupState ? (
                  <div className="space-y-3">
                    <div className={cn("text-xs font-bold uppercase", profile?.twoFactorTotpEnabled ? "text-emerald-400" : "text-foreground/55")}>
                      {profile?.twoFactorTotpEnabled ? "Active" : "Inactive"}
                    </div>

                    {!profile?.twoFactorTotpEnabled ? (
                      <button
                        onClick={handleTotpSetup}
                        disabled={totpBusy || profileLoading}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-muted/30 text-foreground hover:bg-muted/50 transition-all disabled:opacity-60"
                      >
                        {totpBusy ? "Setting up..." : "Set Up"}
                      </button>
                    ) : !confirmDisableTotp ? (
                      <button
                        onClick={() => setConfirmDisableTotp(true)}
                        disabled={totpBusy || profileLoading}
                        className="px-3 py-2 rounded-lg text-xs font-bold bg-red-500/10 text-red-300 hover:bg-red-500/20 transition-all disabled:opacity-60"
                      >
                        Turn Off
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleTotpDisable}
                          disabled={totpBusy || profileLoading}
                          className="px-3 py-2 rounded-lg text-xs font-bold bg-red-500 text-foreground hover:bg-red-600 transition-all disabled:opacity-60"
                        >
                          Onayla
                        </button>
                        <button
                          onClick={() => setConfirmDisableTotp(false)}
                          disabled={totpBusy}
                          className="px-3 py-2 rounded-lg text-xs font-bold bg-muted/30 text-foreground hover:bg-muted/50 transition-all"
                        >
                          Vazgec
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-foreground p-2 rounded-xl w-fit">
                      <img src={totpSetupState.qrDataUrl} alt="Authenticator QR" className="w-28 h-28" />
                    </div>

                    <form onSubmit={handleTotpVerify} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={totpCode}
                        onChange={(event) => setTotpCode(event.target.value)}
                        className="w-full h-11 rounded-lg bg-black/25 border border-border/15 px-3 text-center text-foreground tracking-[0.3em] focus:border-primary focus:outline-none"
                        placeholder="000000"
                      />
                      <button
                        type="submit"
                        disabled={totpBusy}
                className="px-3 h-11 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 transition-all disabled:opacity-60"
                      >
                        Onayla
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>

            {email2faError ? <p className="text-sm text-red-400 mt-4">{email2faError}</p> : null}
            {email2faNotice ? <p className="text-sm text-emerald-400 mt-4">{email2faNotice}</p> : null}
            {totpError ? <p className="text-sm text-red-400 mt-2">{totpError}</p> : null}
            {totpNotice ? <p className="text-sm text-emerald-400 mt-2">{totpNotice}</p> : null}
            <p className="text-xs text-foreground/65 mt-3">Overall 2FA Status: {profile?.twoFactorEnabled ? "Active" : "Inactive"}</p>
          </div>

          <div className="bg-card border border-border/10 rounded-2xl p-6">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">Recovery Codes</h2>
                <p className="mt-1 text-sm text-foreground/65">
                  If you cannot access your authenticator code, you can sign in with these one-time codes.
                </p>
              </div>
              <div className="text-sm text-foreground/70">
                Codes left: <span className="font-bold text-foreground">{profile?.recoveryCodesRemaining ?? 0}</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRegenerateRecoveryCodes}
                disabled={totpBusy || !profile?.twoFactorTotpEnabled}
                className="inline-flex items-center gap-2 rounded-xl border border-border/10 bg-muted/30 px-4 py-2 text-sm font-bold text-foreground transition-all hover:bg-muted/50 disabled:opacity-60"
              >
                {totpBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Regenerate Recovery Codes
              </button>
              {!profile?.twoFactorTotpEnabled ? (
                <span className="text-xs text-foreground/50">Authenticator must be enabled before you can regenerate recovery codes.</span>
              ) : null}
            </div>

            {recoveryCodes.length > 0 ? (
              <div className="mt-4 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4">
                <div className="text-xs font-black uppercase tracking-widest text-amber-100">
                  Your New Recovery Codes
                </div>
                <p className="mt-2 text-sm text-amber-50/85">
                  These codes are shown only once. Store them somewhere safe.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {recoveryCodes.map((code) => (
                    <div key={code} className="rounded-xl border border-amber-300/20 bg-black/20 px-3 py-2 font-mono text-sm text-amber-50">
                      {code}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="bg-red-500/5 border border-red-500/20 rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-5 h-5 text-red-400" />
              <h2 className="text-lg font-bold text-foreground">Delete Account</h2>
            </div>
          <p className="text-sm text-red-200/70 mb-4">This action cannot be undone. All your data will be permanently deleted.</p>

            <form onSubmit={handleDeleteAccount} className="space-y-4 max-w-2xl">
              <div>
                  <label className="text-xs text-red-200/70 font-bold uppercase tracking-wider">Type DELETE to confirm</label>
                <input
                  value={deleteConfirmText}
                  onChange={(event) => setDeleteConfirmText(event.target.value)}
                  className="mt-2 w-full h-11 rounded-xl bg-red-500/10 border border-red-500/20 px-3 text-foreground placeholder:text-red-300/60 focus:border-red-400 focus:outline-none"
                  placeholder="DELETE"
                />
              </div>

              {profile?.hasPassword ? (
                <div>
                  <label className="text-xs text-red-200/70 font-bold uppercase tracking-wider">Current Password</label>
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-red-500/10 border border-red-500/20 px-3 text-foreground placeholder:text-red-300/60 focus:border-red-400 focus:outline-none"
                    placeholder="••••••••"
                  />
                </div>
              ) : null}

              {!profile?.hasPassword && deleteNeedsOtp ? (
                <div>
                  <label className="text-xs text-red-200/70 font-bold uppercase tracking-wider">
                    OTP Code {deleteMethods.length ? `(${deleteMethods.join(" + ")})` : ""}
                  </label>
                  <input
                    type="text"
                    value={deleteOtp}
                    onChange={(event) => setDeleteOtp(event.target.value)}
                    className="mt-2 w-full h-11 rounded-xl bg-red-500/10 border border-red-500/20 px-3 text-foreground tracking-[0.3em] text-center placeholder:text-red-300/60 focus:border-red-400 focus:outline-none"
                    placeholder="000000"
                    maxLength={6}
                  />
                </div>
              ) : null}

              {deleteError ? <p className="text-sm text-red-300">{deleteError}</p> : null}
              {deleteNotice ? <p className="text-sm text-yellow-200">{deleteNotice}</p> : null}

              <button
                type="submit"
                disabled={deleteBusy || profileLoading}
                className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {deleteBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Delete Account
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === "billing" && (
        <div id="settings-panel-billing" role="tabpanel" aria-labelledby="settings-tab-billing" className="space-y-6">
          {billingError ? (
          <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {billingError}
            </div>
          ) : null}

          <div className="bg-card border border-border/10 rounded-2xl p-6 backdrop-blur-md">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-bold text-foreground">Current Plan</h2>
                  <span className="text-[10px] font-black uppercase tracking-widest bg-primary/10 text-primary px-2 py-1 rounded-full">
                    {tier}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{plan.name}</p>
              </div>

              <div className="text-right">
                <div className="text-3xl font-black text-foreground tabular-nums">{credits.toLocaleString()}</div>
                <div className="text-xs text-muted-foreground uppercase font-bold">Credits Remaining</div>
                <div className="mt-1 text-[11px] text-foreground/70">Plan allowance: {plan.credits.toLocaleString()} / month</div>
              </div>
            </div>

            <div className="mt-4">
              <div className="w-full bg-muted/40 rounded-full h-2 overflow-hidden">
                <div className="bg-gradient-to-r from-primary to-purple-600 h-full" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-foreground/65">
                <span>
                  {credits.toLocaleString()} / {plan.credits.toLocaleString()}
                </span>
              {credits < 25 ? <span className="text-yellow-200">Low balance</span> : null}
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3">
              <button
                onClick={handlePortal}
                disabled={commerceBusy !== null || billingLoading}
                className="inline-flex items-center gap-2 bg-muted/30 hover:bg-muted/50 border border-border/10 text-foreground px-4 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-60"
              >
                {commerceBusy === "portal" ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                Manage Subscription
              </button>
            </div>
          </div>

          {summary?.apiUsage && (
            <div className="bg-card border border-border/10 rounded-2xl p-6 backdrop-blur-md">
              <div className="flex items-center gap-2 mb-4">
                <ShieldCheck className={cn("w-5 h-5",
                  summary.apiUsage.state === "NORMAL" ? "text-emerald-400" :
                    summary.apiUsage.state === "WARNING" ? "text-yellow-400" :
                      summary.apiUsage.state === "CACHE_ONLY" ? "text-orange-400" : "text-red-400"
                )} />
                <h2 className="text-lg font-bold text-foreground">Cost Health</h2>
                <span className={cn("text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full",
                  summary.apiUsage.state === "NORMAL" ? "bg-emerald-500/10 text-emerald-400" :
                    summary.apiUsage.state === "WARNING" ? "bg-yellow-500/10 text-yellow-400" :
                      summary.apiUsage.state === "CACHE_ONLY" ? "bg-orange-500/10 text-orange-400" : "bg-red-500/10 text-red-400"
                )}>
                  {summary.apiUsage.state === "NORMAL" ? "Normal" :
                    summary.apiUsage.state === "WARNING" ? "Warning" :
                      summary.apiUsage.state === "CACHE_ONLY" ? "Restricted Mode" : "Limit Reached"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Estimated Google API Spend</div>
                  <div className="text-2xl font-black text-foreground tabular-nums">
                    ${summary.apiUsage.spend.toFixed(2)}
                    <span className="text-sm text-muted-foreground font-normal ml-1">/ ${summary.apiUsage.limit.toFixed(2)}</span>
                  </div>

                  <div className="mt-3 w-full bg-muted/40 rounded-full h-2 overflow-hidden">
                    <div
                      className={cn("h-full transition-all",
                        summary.apiUsage.state === "NORMAL" ? "bg-emerald-500" :
                          summary.apiUsage.state === "WARNING" ? "bg-yellow-500" :
                            summary.apiUsage.state === "CACHE_ONLY" ? "bg-orange-500" : "bg-red-500"
                      )}
                      style={{ width: `${Math.min(100, Math.max(2, (summary.apiUsage.usageRatio || 0) * 100))}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-2 text-sm text-muted-foreground">
                  <div className="flex justify-between">
                    <span>Usage Level:</span>
                    <span className="text-foreground font-bold">%{((summary.apiUsage.usageRatio || 0) * 100).toFixed(1)}</span>
                  </div>
                  {summary.apiUsage.state === "CACHE_ONLY" && (
                    <div className="text-orange-300 text-xs bg-orange-500/10 p-2 rounded-lg border border-orange-500/20">
                      You have reached 90% of the limit. New Google searches are paused, and only cached data is available.
                    </div>
                  )}
                  {summary.apiUsage.state === "BLOCKED" && (
                    <div className="text-red-300 text-xs bg-red-500/10 p-2 rounded-lg border border-red-500/20">
                      Your monthly limit has been reached. Search is paused until next month.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-lg font-bold text-foreground">Plans</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
              {(Object.entries(PLANS) as [SubscriptionTier, (typeof PLANS)["FREE"]][]).map(([key, nextPlan]) => {
                const isActive = key === tier;
                const isPopular = key === "PRO";

                return (
                  <div
                    key={key}
                    className={cn(
                      "relative flex flex-col p-6 rounded-2xl border transition-all",
                      isPopular
                        ? "bg-gradient-to-b from-primary/20 to-black/40 border-primary/50 shadow-2xl shadow-primary/10"
                        : "bg-muted/20 border-border/10 hover:border-border/20"
                    )}
                  >
                    {isPopular ? (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-primary to-purple-600 text-foreground text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider shadow-lg">
                        Most Popular
                      </div>
                    ) : null}

                    <div className="mb-4">
                      <div className="text-xs font-black uppercase tracking-widest text-foreground/65">{nextPlan.name}</div>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-3xl font-black text-foreground">{nextPlan.price}</span>
                        {nextPlan.price !== "$0" ? <span className="text-sm text-muted-foreground">/month</span> : null}
                      </div>
                    </div>

                    <ul className="flex-1 space-y-3 mb-6 text-sm text-muted-foreground">
                      <li className="flex items-center gap-2">
                        <Zap className="w-4 h-4 text-yellow-400 shrink-0" />
                        <span className="font-bold text-foreground">{nextPlan.credits.toLocaleString()}</span> credits / month
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-foreground">{nextPlan.resultsPerSearch}</span> results / search
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                        {nextPlan.maxHistoryDays} days of history
                      </li>
                    </ul>

                    <button
                      onClick={() => handlePlan(key)}
                      disabled={isActive || commerceBusy !== null || key === "FREE" || billingLoading}
                      className={cn(
                        "w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2",
                        isActive
                          ? "bg-muted/20 text-muted-foreground cursor-not-allowed"
                          : isPopular
                ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/25"
                : "bg-foreground text-background hover:bg-foreground/85"
                      )}
                    >
                      {commerceBusy === `plan:${key}` ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isActive ? (
                        "Current Plan"
                      ) : key === "FREE" ? (
                        "Free"
                      ) : (
                        "Choose Plan"
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-lg font-bold text-foreground">One-Time Credit Top-Up</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {TOPUP_PACKS.map((pack) => (
                <div key={pack.id} className="bg-muted/20 border border-border/10 rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <div className="text-foreground font-black">{pack.label}</div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-foreground/65">Top-up</div>
                  </div>
                  <div className="mt-1 text-xs text-foreground/70">{pack.credits.toLocaleString()} credits added</div>

                  <button
                    onClick={() => handleTopup(pack.id)}
                    disabled={commerceBusy !== null || billingLoading}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 bg-foreground text-background hover:bg-foreground/85 font-bold text-sm py-3 rounded-xl transition-all disabled:opacity-60"
                  >
                    {commerceBusy === `topup:${pack.id}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Buy Now
                  </button>
                </div>
              ))}
            </div>
            <p className="text-xs text-foreground/65">
              Stripe top-up packs require <span className="font-mono">STRIPE_TOPUP_1000_PRICE_ID</span>,{" "}
              <span className="font-mono">STRIPE_TOPUP_5000_PRICE_ID</span>,{" "}
              <span className="font-mono">STRIPE_TOPUP_20000_PRICE_ID</span> environment variables.
            </p>
          </div>

          <RefundsPanel />
        </div>
      )}

      <UserStepUpDialog
        open={Boolean(stepUpChallenge)}
        busy={stepUpBusy}
        error={stepUpError}
        title={stepUpTitle}
        description={stepUpDescription}
        challenge={stepUpChallenge}
        onCancel={closeStepUpDialog}
        onSubmit={submitStepUpDialog}
      />
    </div>
  );
}


