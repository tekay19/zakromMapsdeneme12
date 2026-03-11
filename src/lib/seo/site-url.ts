const DEFAULT_SITE_URL = "https://zakrom.io";

function normalizeSiteUrl(value: string): string {
  const raw = value.trim();
  if (!raw) return DEFAULT_SITE_URL;

  const withProtocol = raw.startsWith("http://") || raw.startsWith("https://")
    ? raw
    : `https://${raw}`;

  try {
    return new URL(withProtocol).origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function getSiteUrl(): string {
  const fromEnv =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.APP_URL ??
    process.env.NEXTAUTH_URL;

  if (!fromEnv) return DEFAULT_SITE_URL;
  return normalizeSiteUrl(fromEnv);
}

export function toAbsoluteUrl(pathname: string): string {
  const safePathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return new URL(safePathname, getSiteUrl()).toString();
}
