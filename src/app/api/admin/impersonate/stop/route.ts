import { IMPERSONATION_COOKIE_NAME, IMPERSONATION_COOKIE_ALIASES, verifyImpersonationToken } from "@/lib/auth/impersonation";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { logAuditEvent } from "@/lib/auth/audit";

export async function POST(request: Request) {
    const cookieStore = await cookies();

    // Attempt to read the impersonation token for audit purposes
    let adminId: string | null = null;
    let targetUserId: string | null = null;
    for (const alias of IMPERSONATION_COOKIE_ALIASES) {
        const cookie = cookieStore.get(alias);
        if (cookie?.value) {
            try {
                const decoded = await verifyImpersonationToken(cookie.value);
                if (decoded) {
                    adminId = (decoded.impersonatedBy as string) || null;
                    targetUserId = (decoded.sub as string) || null;
                }
            } catch { /* ignore */ }
            break;
        }
    }

    // Clear all possible impersonation cookie aliases
    for (const alias of IMPERSONATION_COOKIE_ALIASES) {
        cookieStore.delete(alias);
    }

    // Audit log the stop event
    if (adminId) {
        void logAuditEvent({
            userId: adminId,
            action: "ADMIN_IMPERSONATE_STOP",
            ip: request.headers.get("x-forwarded-for") || "",
            metadata: { targetUserId },
        });
    }

    // Redirect back to the admin users list
    return NextResponse.redirect(new URL("/admin/users", request.url));
}
