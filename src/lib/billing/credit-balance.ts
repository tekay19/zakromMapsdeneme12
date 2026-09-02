export function applyPlanCreditFloor(
  currentCredits: number | null | undefined,
  planCredits: number | null | undefined
) {
  const normalizedCurrent = Number.isFinite(Number(currentCredits))
    ? Math.max(0, Math.floor(Number(currentCredits)))
    : 0;
  const normalizedPlan = Number.isFinite(Number(planCredits))
    ? Math.max(0, Math.floor(Number(planCredits)))
    : 0;

  const nextCredits = Math.max(normalizedCurrent, normalizedPlan);

  return {
    currentCredits: normalizedCurrent,
    nextCredits,
    grantedCredits: nextCredits - normalizedCurrent,
  };
}

type CreditRowLockClient = {
  $queryRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
};

/**
 * Reads the user's balance under a row lock inside the given transaction.
 *
 * Concurrent `credits: { increment }` writes (topups, refunds) block until this
 * transaction commits, so a value read here can safely be turned into an absolute
 * write without clobbering a payment that landed in between.
 */
export async function lockUserCredits(tx: CreditRowLockClient, userId: string): Promise<number> {
  const rows = (await tx.$queryRaw`SELECT "credits" FROM "User" WHERE "id" = ${userId} FOR UPDATE`) as Array<{
    credits: number | bigint | null;
  }>;
  const raw = rows?.[0]?.credits;
  return Number.isFinite(Number(raw)) ? Math.max(0, Math.floor(Number(raw))) : 0;
}
