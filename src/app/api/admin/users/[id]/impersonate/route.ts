import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import {
    createImpersonationToken,
    IMPERSONATION_COOKIE_NAME,
    IMPERSONATION_MAX_AGE_SECONDS,
} from "@/lib/auth/impersonation";
import { cookies } from "next/headers";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";
import { logAuditEvent } from "@/lib/auth/audit";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin("manage_user_impersonation");
        const { id } = await params;
        const body = await readOptionalAdminJsonBody(request);

        await requireAdminStepUp({
            adminUserId: admin.userId,
            action: "impersonation_start",
            payload: extractAdminStepUpPayload(body),
            request,
        });

        if (admin.userId === id) {
            return Response.json({ error: "Kendinizi impersonate edemezsiniz." }, { status: 400 });
        }

        const targetUser = await prisma.user.findUnique({
            where: { id },
            select: { id: true }
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
        }

        // Generate impersonation token
        const token = await createImpersonationToken({
            adminUserId: admin.userId,
            adminRole: admin.role,
            sessionNonce: admin.sessionNonce,
            jwtValidFrom: Math.floor(admin.jwtValidFrom.getTime() / 1000),
            targetUserId: targetUser.id,
        });

        const cookieStore = await cookies();
        cookieStore.set({
            name: IMPERSONATION_COOKIE_NAME,
            value: token,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: IMPERSONATION_MAX_AGE_SECONDS,
            path: "/"
        });

        await logAuditEvent({
            actorUserId: admin.userId,
            actorRole: admin.role,
            action: "ADMIN_IMPERSONATE_START",
            targetType: "user",
            targetId: targetUser.id,
            metadata: {
                targetUserId: targetUser.id,
            },
            result: "success",
        });

        return Response.json({ success: true, redirectUrl: "/dashboard" });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
