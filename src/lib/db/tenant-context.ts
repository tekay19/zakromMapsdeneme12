import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type TenantTransaction = Prisma.TransactionClient;
type TenantClient = {
  $transaction: typeof prisma.$transaction;
};

export function isTenantRlsEnabled() {
  return process.env.SECURITY_RLS_ENABLED === "true";
}

export async function withTenantContext(tx: TenantTransaction, userId: string) {
  const tenantId = String(userId || "").trim();
  if (!tenantId) {
    throw new Error("Tenant context requires a valid userId.");
  }

  const rlsEnabled = isTenantRlsEnabled() ? "true" : "false";
  await tx.$executeRaw`SELECT set_config('app.current_user_id', ${tenantId}, true)`;
  await tx.$executeRaw`SELECT set_config('app.security_rls_enabled', ${rlsEnabled}, true)`;
}

export async function withTenantTransaction<T>(
  userId: string,
  fn: (tx: TenantTransaction) => Promise<T>,
  options?: { client?: TenantClient }
): Promise<T> {
  const client = options?.client || prisma;
  return client.$transaction(async (tx) => {
    await withTenantContext(tx as TenantTransaction, userId);
    return fn(tx as TenantTransaction);
  });
}
