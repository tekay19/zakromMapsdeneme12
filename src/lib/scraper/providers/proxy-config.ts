const SUPPORTED_PROXY_PROTOCOLS = new Set(["http:", "https:", "socks4:", "socks5:"]);

export type OutboundProxyMode = "none" | "outbound_proxy_url" | "proxy_list";
export type PlaywrightProxyMode =
  | "disabled"
  | "playwright_proxy_url"
  | "outbound_proxy_url"
  | "proxy_list"
  | "none";

export type OutboundProxySelection = {
  mode: OutboundProxyMode;
  proxies: string[];
  selectedProxyUrl: string | null;
  selectedProxyRedacted: string | null;
};

export type PlaywrightProxySettings = {
  enabled: boolean;
  mode: PlaywrightProxyMode;
  server: string | null;
  bypass: string;
  redacted: string | null;
  fingerprint: string;
};

function normalizeProtocol(protocol: string) {
  return protocol.endsWith(":") ? protocol.toLowerCase() : `${protocol.toLowerCase()}:`;
}

export function normalizeProxyUrl(value: string | null | undefined): string | null {
  const raw = (value || "").trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (!SUPPORTED_PROXY_PROTOCOLS.has(normalizeProtocol(parsed.protocol))) {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    const auth =
      parsed.username || parsed.password
        ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ""}@`
        : "";
    const pathname = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${parsed.protocol}//${auth}${parsed.host}${pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function parseProxyList(value: string | null | undefined): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const proxies: string[] = [];

  for (const item of value.split(",")) {
    const normalized = normalizeProxyUrl(item);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    proxies.push(normalized);
  }

  return proxies;
}

export function redactProxyUrl(value: string | null | undefined): string | null {
  const normalized = normalizeProxyUrl(value);
  if (!normalized) return null;

  try {
    const parsed = new URL(normalized);
    const auth = parsed.username || parsed.password ? "***@" : "";
    return `${parsed.protocol}//${auth}${parsed.host}`;
  } catch {
    return null;
  }
}

function parseBooleanEnv(value: string | undefined, fallback = false): boolean {
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

export function resolveOutboundProxySelection(env: NodeJS.ProcessEnv = process.env): OutboundProxySelection {
  const explicit = normalizeProxyUrl(env.OUTBOUND_PROXY_URL);
  if (explicit) {
    return {
      mode: "outbound_proxy_url",
      proxies: [explicit],
      selectedProxyUrl: explicit,
      selectedProxyRedacted: redactProxyUrl(explicit),
    };
  }

  const proxies = parseProxyList(env.PROXY_LIST);
  if (proxies.length > 0) {
    return {
      mode: "proxy_list",
      proxies,
      selectedProxyUrl: proxies[0],
      selectedProxyRedacted: redactProxyUrl(proxies[0]),
    };
  }

  return {
    mode: "none",
    proxies: [],
    selectedProxyUrl: null,
    selectedProxyRedacted: null,
  };
}

export function resolvePlaywrightProxySettings(env: NodeJS.ProcessEnv = process.env): PlaywrightProxySettings {
  const enabled = parseBooleanEnv(env.PLAYWRIGHT_PROXY_ENABLED, false);
  const bypass = (env.PLAYWRIGHT_PROXY_BYPASS || "127.0.0.1,localhost").trim();

  if (!enabled) {
    return {
      enabled: false,
      mode: "disabled",
      server: null,
      bypass,
      redacted: null,
      fingerprint: "disabled",
    };
  }

  const explicit = normalizeProxyUrl(env.PLAYWRIGHT_PROXY_URL);
  if (explicit) {
    return {
      enabled: true,
      mode: "playwright_proxy_url",
      server: explicit,
      bypass,
      redacted: redactProxyUrl(explicit),
      fingerprint: JSON.stringify({ server: explicit, bypass }),
    };
  }

  const outbound = resolveOutboundProxySelection(env);
  if (outbound.selectedProxyUrl) {
    return {
      enabled: true,
      mode: outbound.mode === "proxy_list" ? "proxy_list" : "outbound_proxy_url",
      server: outbound.selectedProxyUrl,
      bypass,
      redacted: outbound.selectedProxyRedacted,
      fingerprint: JSON.stringify({ server: outbound.selectedProxyUrl, bypass }),
    };
  }

  return {
    enabled: false,
    mode: "none",
    server: null,
    bypass,
    redacted: null,
    fingerprint: "none",
  };
}
