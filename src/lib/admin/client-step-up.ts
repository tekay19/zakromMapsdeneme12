export function isAdminStepUpErrorCode(code: unknown) {
  return code === "STEP_UP_REQUIRED" || code === "STEP_UP_FAILED" || code === "STEP_UP_UNAVAILABLE";
}

export function getAdminMutationError(data: unknown, fallback: string) {
  if (!data || typeof data !== "object") {
    return fallback;
  }

  const candidate = (data as { error?: unknown }).error;
  return typeof candidate === "string" && candidate.trim() ? candidate : fallback;
}
