function normalizeOrigin(value: string): string | null {
  const raw = value.trim();
  if (!raw) return null;

  const withProtocol =
    raw.startsWith("http://") || raw.startsWith("https://")
      ? raw
      : `https://${raw}`;

  try {
    return new URL(withProtocol).origin;
  } catch {
    return null;
  }
}

export function getPublicAppOrigin(): string | null {
  return normalizeOrigin(
    process.env.NEXT_PUBLIC_APP_URL ??
      process.env.APP_URL ??
      process.env.NEXTAUTH_URL ??
      "",
  );
}

export function toPublicAppUrl(pathname: string): string {
  const safePathname = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const origin = getPublicAppOrigin();

  if (!origin) {
    return safePathname;
  }

  return new URL(safePathname, origin).toString();
}
