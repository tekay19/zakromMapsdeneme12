import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { createImpersonationToken, IMPERSONATION_COOKIE_NAME } from "@/lib/auth/impersonation";
import { cookies } from "next/headers";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin();
        const { id } = await params;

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
        const token = await createImpersonationToken(admin.userId, targetUser.id);

        // Set the cookie (1 hour expiry)
        const cookieStore = await cookies();
        cookieStore.set({
            name: IMPERSONATION_COOKIE_NAME,
            value: token,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 60 * 60, // 1 hour
            path: "/"
        });

        // Audit Log
        await prisma.auditLog.create({
            data: {
                userId: admin.userId,
                action: "ADMIN_IMPERSONATE_START",
                ip: request.headers.get("x-forwarded-for") || "",
                metadata: {
                    targetUserId: targetUser.id
                }
            }
        });

        return Response.json({ success: true, redirectUrl: "/dashboard" });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
