import { prisma } from "@/lib/prisma";
import { Prisma, type UserRole } from "@prisma/client";
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { withTenantTransaction } from "@/lib/db/tenant-context";

type AuditInput = {
    actorUserId?: string | null;
    actorRole?: UserRole | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    diff?: Prisma.InputJsonValue;
    result?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    requestId?: string | null;
    apiKeyFingerprint?: string | null;
    riskScore?: number | null;
    route?: string | null;
    metadata?: Prisma.InputJsonValue;
    userId?: string | null;
};

export async function logAuditEvent({
    actorUserId,
    actorRole,
    action,
    targetType,
    targetId,
    diff,
    result,
    ip,
    userAgent,
    requestId,
    apiKeyFingerprint,
    riskScore,
    route,
    metadata,
    userId,
}: AuditInput) {
    try {
        const resolvedActorUserId = actorUserId ?? userId ?? null;
        let resolvedActorRole = actorRole ?? null;

        if (!resolvedActorRole && resolvedActorUserId) {
            resolvedActorRole =
                (
                    await prisma.user.findUnique({
                        where: { id: resolvedActorUserId },
                        select: { role: true },
                    })
                )?.role ?? null;
        }

        const payload = {
            ts: new Date().toISOString(),
            action,
            actorUserId: resolvedActorUserId,
            actorRole: resolvedActorRole,
            targetType: targetType ?? null,
            targetId: targetId ?? null,
            diff: diff ?? null,
            result: result ?? "success",
            ip: ip ?? null,
            userAgent: userAgent ?? null,
            requestId: requestId ?? null,
            apiKeyFingerprint: apiKeyFingerprint ?? null,
            riskScore: typeof riskScore === "number" ? Math.floor(riskScore) : null,
            route: route ?? null,
            metadata: metadata ?? null,
        };

        if (process.env.AUDIT_LOG_CONSOLE === "true" || process.env.NODE_ENV !== "production") {
            // Keep logs easy to scan while developing.
            console.info(`[AUDIT] ${action}`, payload);
        }

        // Optional local file sink (useful for `tail -f` during dev).
        // Format: JSONL (one event per line).
        const logFile = process.env.AUDIT_LOG_FILE;
        if (typeof logFile === "string" && logFile.trim().length > 0) {
            const fullPath = path.isAbsolute(logFile) ? logFile : path.join(process.cwd(), logFile);
            void (async () => {
                await mkdir(path.dirname(fullPath), { recursive: true });
                await appendFile(fullPath, JSON.stringify(payload) + "\n", "utf8");
            })().catch(() => {});
        }

        const createData = {
            actorUserId: resolvedActorUserId,
            actorRole: resolvedActorRole,
            action,
            targetType: targetType ?? null,
            targetId: targetId ?? null,
            diff: diff ?? undefined,
            result: result ?? "success",
            ip: ip ?? null,
            userAgent: userAgent ?? null,
            requestId: requestId ?? null,
            apiKeyFingerprint: apiKeyFingerprint ?? null,
            riskScore: typeof riskScore === "number" ? Math.floor(riskScore) : null,
            route: route ?? null,
            metadata: metadata ?? undefined,
        };

        if (resolvedActorUserId) {
            await withTenantTransaction(resolvedActorUserId, async (tx: any) => {
                await tx.auditLog.create({ data: createData });
            });
        } else {
            await prisma.auditLog.create({ data: createData });
        }
    } catch (auditError) {
        console.error("[AUDIT] Failed to persist audit event:", {
            action,
            actorUserId: actorUserId ?? userId ?? null,
            error: auditError instanceof Error ? auditError.message : String(auditError),
        });
    }
}
