import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string; keyId: string }> }
) {
    try {
        const admin = await requireAdmin("manage_user_api_keys");
        const { id, keyId } = await params;

        const apiKey = await prisma.apiKey.findUnique({
            where: { id: keyId }
        });

        if (!apiKey || apiKey.userId !== id) {
            return Response.json({ error: "API Key bulunamadı." }, { status: 404 });
        }

        if (apiKey.revokedAt) {
            return Response.json({ error: "Bu API Key zaten iptal edilmiş." }, { status: 400 });
        }

        await prisma.$transaction([
            prisma.apiKey.update({
                where: { id: keyId },
                data: { revokedAt: new Date() }
            }),
            prisma.auditLog.create({
                data: {
                    actorUserId: admin.userId,
                    actorRole: admin.role,
                    action: "ADMIN_API_KEY_REVOKE",
                    ip: request.headers.get("x-forwarded-for") || "",
                    targetType: "api_key",
                    targetId: keyId,
                    metadata: {
                        targetUserId: id,
                        apiKeyId: keyId,
                        fingerprint: apiKey.fingerprint
                    }
                }
            })
        ]);

        return Response.json({ success: true });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
