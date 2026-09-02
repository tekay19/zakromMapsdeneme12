import { requireAdmin, adminErrorResponse, getSuperAdminEmails } from "@/lib/auth/admin-guard";
import { prisma } from "@/lib/prisma";
import { logAuditEvent } from "@/lib/auth/audit";
import { sendAdminAlertEmail } from "@/lib/auth/email";
import { extractAdminStepUpPayload, readOptionalAdminJsonBody, requireAdminStepUp } from "@/lib/admin/step-up";

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin("manage_user_credits");
        const { id: targetUserId } = await params;

        const body = await readOptionalAdminJsonBody(request);
        const { amount, reason } = body;

        await requireAdminStepUp({
            adminUserId: admin.userId,
            action: "user_credits",
            payload: extractAdminStepUpPayload(body),
            request,
        });

        if (typeof amount !== "number" || amount === 0) {
            return Response.json({ error: "Geçerli bir miktar giriniz." }, { status: 400 });
        }

        if (!reason || typeof reason !== "string" || reason.trim().length < 3) {
            return Response.json({ error: "Bir sebep belirtmelisiniz (min 3 karakter)." }, { status: 400 });
        }

        // Check target user exists
        const targetUser = await prisma.user.findUnique({
            where: { id: targetUserId },
            select: { id: true, credits: true, email: true },
        });

        if (!targetUser) {
            return Response.json({ error: "Kullanıcı bulunamadı." }, { status: 404 });
        }

        // Prevent negative balance (if subtracting)
        if (amount < 0 && targetUser.credits + amount < 0) {
            return Response.json(
                { error: `Yetersiz bakiye. Mevcut: ${targetUser.credits}, İstenilen: ${amount}` },
                { status: 400 }
            );
        }

        // Atomic transaction: guarded update (no overdraw under concurrency) + transaction log
        const updatedUser = await prisma.$transaction(async (tx: any) => {
            const updated = await tx.user.updateMany({
                where: {
                    id: targetUserId,
                    ...(amount < 0 ? { credits: { gte: -amount } } : {}),
                },
                data: { credits: { increment: amount } },
            });
            if (updated.count === 0) {
                return null;
            }

            const fresh = await tx.user.findUnique({
                where: { id: targetUserId },
                select: { credits: true },
            });

            await tx.creditTransaction.create({
                data: {
                    userId: targetUserId,
                    amount,
                    type: amount > 0 ? "BONUS" : "ADMIN_DEDUCTION",
                    description: `Admin ayarlaması: ${reason}`,
                    metadata: {
                        adminId: admin.userId,
                        adminEmail: admin.email,
                        reason: reason.trim(),
                        previousCredits: targetUser.credits,
                    },
                },
            });

            return { credits: Number(fresh?.credits ?? targetUser.credits + amount) };
        });

        if (!updatedUser) {
            return Response.json(
                { error: "Yetersiz bakiye: bakiye bu islem sirasinda degisti. Lutfen tekrar deneyin." },
                { status: 400 }
            );
        }

        // Audit log (non-blocking)
        void logAuditEvent({
            actorUserId: admin.userId,
            actorRole: admin.role,
            action: "ADMIN_CREDIT_ADJUST",
            targetType: "user",
            targetId: targetUserId,
            result: "success",
            metadata: {
                targetUserId,
                targetEmail: targetUser.email,
                amount,
                reason: reason.trim(),
                previousCredits: targetUser.credits,
                newCredits: updatedUser.credits,
            },
        });

        // Setup Email Alerts for Super Admins
        const superAdmins = getSuperAdminEmails();
        const actionDetails = `Kredi Ayarlaması\nMiktar: ${amount > 0 ? "+" : ""}${amount}\nEski Bakiye: ${targetUser.credits}\nYeni Bakiye: ${updatedUser.credits}\nSebep: ${reason.trim()}`;
        for (const email of superAdmins) {
            void sendAdminAlertEmail(email, admin.email ?? admin.userId, targetUser.email || targetUser.id, actionDetails).catch(() => { });
        }

        return Response.json({
            success: true,
            previousCredits: targetUser.credits,
            newCredits: updatedUser.credits,
        });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
