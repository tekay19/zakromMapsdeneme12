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
