"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";

import { adminMutationFetch } from "@/lib/admin/client-fetch";

export function ImpersonationBanner({ email }: { email: string }) {
  const [isStopping, setIsStopping] = useState(false);

  async function handleStopImpersonation() {
    setIsStopping(true);

    try {
      await adminMutationFetch("/api/admin/impersonate/stop", {
        method: "POST",
      });
    } catch {
      // Prefer redirecting back to the admin area even if the fetch call fails locally.
    }

    window.location.href = "/admin/users";
  }

  return (
    <div className="relative z-[9999] flex items-center justify-center gap-3 bg-red-500 px-4 py-2 text-white shadow-md">
      <AlertTriangle className="h-5 w-5 flex-shrink-0" />
      <p className="text-center text-sm font-bold">
        Su anda <span className="underline">{email}</span> kullanicisi olarak islem yapiyorsunuz.
      </p>
      <button
        type="button"
        onClick={handleStopImpersonation}
        disabled={isStopping}
        className="ml-2 rounded bg-white px-3 py-1 text-xs font-black uppercase text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60"
      >
        {isStopping ? "Cikiliyor..." : "Cikis Yap"}
      </button>
    </div>
  );
}
