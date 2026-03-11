"use client";

import { AlertTriangle } from "lucide-react";

export function ImpersonationBanner({ email }: { email: string }) {
    return (
        <div className="bg-red-500 text-white px-4 py-2 flex items-center justify-center gap-3 z-[9999] relative shadow-md">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            <p className="text-sm font-bold text-center">
                Şu anda <span className="underline">{email}</span> kullanıcısı olarak işlem yapıyorsunuz.
            </p>
            <form action="/api/admin/impersonate/stop" method="POST">
                <button
                    type="submit"
                    className="ml-2 px-3 py-1 bg-white text-red-600 rounded text-xs font-black uppercase hover:bg-red-50 transition-colors"
                >
                    Çıkış Yap
                </button>
            </form>
        </div>
    );
}
