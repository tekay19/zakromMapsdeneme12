import "dotenv/config";

import { resolveOutboundProxySelection } from "@/lib/scraper/providers/proxy-config";
import { readProxyLogSnapshot, waitForProxyLogGrowth } from "./proxy-test-utils";

async function main() {
  const proxy = resolveOutboundProxySelection();
  if (!proxy.selectedProxyUrl) {
    throw new Error("No outbound proxy configured. Set OUTBOUND_PROXY_URL or PROXY_LIST first.");
  }

  const pythonBaseUrl = (process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
  const before = readProxyLogSnapshot();

  const response = await fetch(`${pythonBaseUrl}/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: "https://www.iana.org/domains/reserved",
    }),
  });

  if (!response.ok) {
    throw new Error(`Python extractor returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as {
    ok?: boolean;
    diagnostics?: Record<string, unknown>;
  };

  if (payload?.ok !== true) {
    throw new Error(`Python extractor returned non-ok payload: ${JSON.stringify(payload)}`);
  }

  const after = await waitForProxyLogGrowth(before);
  console.log(
    JSON.stringify(
      {
        ok: true,
        proxy: proxy.selectedProxyRedacted,
        proxyMode: payload?.diagnostics?.proxyMode || null,
        logBefore: before,
        logAfter: after,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error("verify-proxy-python failed:", error);
  process.exitCode = 1;
});
