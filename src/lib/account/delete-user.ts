import { prisma } from "@/lib/prisma";

/**
 * Removes a user account together with the rows that would otherwise block the delete.
 *
 * `CreditTransaction.user` is a RESTRICT foreign key and `AuditLog.actor` must keep its
 * rows, so a bare `user.delete` fails for any account with credit history. Both the
 * self-service and the admin deletion paths go through this helper so they behave the same.
 */
export async function deleteUserAccount(userId: string): Promise<void> {
    await prisma.$transaction([
        prisma.auditLog.updateMany({
            where: { actorUserId: userId },
            data: { actorUserId: null },
        }),
        prisma.creditTransaction.deleteMany({
            where: { userId },
        }),
        prisma.user.delete({
            where: { id: userId },
        }),
    ]);
}
