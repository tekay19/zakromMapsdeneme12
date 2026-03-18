import "dotenv/config";

import { resolvePlaywrightProxySettings } from "@/lib/scraper/providers/proxy-config";
import { readProxyLogSnapshot, waitForProxyLogGrowth } from "./proxy-test-utils";

async function main() {
  const proxy = resolvePlaywrightProxySettings();
  if (!proxy.enabled || !proxy.server) {
    throw new Error("Playwright proxy is disabled. Set PLAYWRIGHT_PROXY_ENABLED=true first.");
  }

  const pythonBaseUrl = (process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
  const before = readProxyLogSnapshot();

  const response = await fetch(`${pythonBaseUrl}/browser-smoke`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: "https://example.com",
    }),
  });

  if (!response.ok) {
    throw new Error(`Browser smoke endpoint returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as {
    ok?: boolean;
    title?: string;
    proxyMode?: string | null;
    proxy?: string | null;
  };

  if (payload?.ok !== true) {
    throw new Error(`Browser smoke returned non-ok payload: ${JSON.stringify(payload)}`);
  }

  const after = await waitForProxyLogGrowth(before);
  console.log(
    JSON.stringify(
      {
        ok: true,
        title: payload?.title || null,
        proxy: payload?.proxy || proxy.redacted,
        proxyMode: payload?.proxyMode || proxy.mode,
        logBefore: before,
        logAfter: after,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error("verify-proxy-playwright failed:", error);
  process.exitCode = 1;
});
