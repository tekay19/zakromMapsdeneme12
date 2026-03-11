export type UnlockedEmptyEmailState = "loading" | "queued" | "no_record" | "failed" | "skipped";

export function resolveUnlockedEmptyEmailState(scrapeStatus: string | null | undefined): UnlockedEmptyEmailState {
  const normalized = (scrapeStatus || "").trim().toUpperCase();
  if (normalized === "PROCESSING") return "loading";
  if (normalized === "QUEUED" || normalized === "PENDING") return "queued";
  if (normalized === "COMPLETED") return "no_record";
  if (normalized === "FAILED") return "failed";
  if (normalized === "SKIPPED") return "skipped";
  return "queued";
}
