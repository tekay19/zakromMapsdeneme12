import { cookies } from "next/headers";

import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { logAuditEvent } from "@/lib/auth/audit";
import { invalidateUserSessions } from "@/lib/auth/session-lifecycle";
import { ADMIN_CSRF_COOKIE_NAME } from "@/lib/admin/mutation-security";
import { IMPERSONATION_COOKIE_ALIASES } from "@/lib/auth/impersonation";

export async function POST(request: Request) {
    try {
        const admin = await requireAdmin("access_super_admin_panel");

        const clientIp = request.headers.get("x-forwarded-for") || "unknown";
        const userAgent = request.headers.get("user-agent") || "unknown";

        // 1. Tum oturumlari gecersiz kil (session nonce rotate + jwtValidFrom)
        await invalidateUserSessions(admin.userId, { rotateSessionNonce: true });

        // 2. Cookie'leri temizle
        const cookieStore = await cookies();

        // Admin CSRF cookie
        cookieStore.delete(ADMIN_CSRF_COOKIE_NAME);

        // Impersonation cookie'leri
        for (const alias of IMPERSONATION_COOKIE_ALIASES) {
            cookieStore.delete(alias);
        }

        // Session cookie'leri
        for (const name of ["__Secure-authjs.session-token", "authjs.session-token"]) {
            cookieStore.delete(name);
        }

        // Step-up session cookie'leri
        for (const name of ["__Secure-zakrom.admin.stepup", "zakrom.admin.stepup", "__Secure-zakrom.user.stepup", "zakrom.user.stepup"]) {
            cookieStore.delete(name);
        }

        // 3. Audit log
        void logAuditEvent({
            userId: admin.userId,
            action: "ADMIN_LOGOUT",
            ip: clientIp,
            userAgent,
            metadata: {
                adminEmail: admin.email,
            },
        });

        return Response.json({ ok: true, redirectUrl: "/auth/signin" });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
