/**
 * Validates and resolves a redirect URL candidate to prevent open redirect attacks.
 * Only allows same-origin relative paths starting with a single forward slash.
 */
export function resolveSafeRedirect(candidate: string | undefined, fallback: string): string {
  if (!candidate) return fallback;
  // Must start with exactly one "/" followed by a non-slash, non-backslash, non-@ char (or end of string)
  if (!/^\/(?:[^/\\@]|$)/.test(candidate)) return fallback;
  try {
    const parsed = new URL(candidate, "http://localhost");
    if (parsed.host !== "localhost") return fallback;
  } catch {
    return fallback;
  }
  return candidate;
}
