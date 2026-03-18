import { beforeEach, describe, expect, it } from "@jest/globals";

import {
  normalizeProxyUrl,
  parseProxyList,
  redactProxyUrl,
  resolveOutboundProxySelection,
  resolvePlaywrightProxySettings,
} from "@/lib/scraper/providers/proxy-config";

describe("proxy config helpers", () => {
  beforeEach(() => {
    delete process.env.OUTBOUND_PROXY_URL;
    delete process.env.PROXY_LIST;
    delete process.env.PLAYWRIGHT_PROXY_ENABLED;
    delete process.env.PLAYWRIGHT_PROXY_URL;
    delete process.env.PLAYWRIGHT_PROXY_BYPASS;
  });

  it("normalizes supported proxy URLs and rejects invalid ones", () => {
    expect(normalizeProxyUrl("http://127.0.0.1:3128")).toBe("http://127.0.0.1:3128");
    expect(normalizeProxyUrl("socks5://127.0.0.1:1080")).toBe("socks5://127.0.0.1:1080");
    expect(normalizeProxyUrl("ftp://127.0.0.1:21")).toBeNull();
    expect(normalizeProxyUrl("")).toBeNull();
  });

  it("parses proxy lists and drops duplicates or invalid values", () => {
    const proxies = parseProxyList(
      "http://127.0.0.1:3128,http://127.0.0.1:3128,bad-value,https://127.0.0.1:4443"
    );

    expect(proxies).toEqual(["http://127.0.0.1:3128", "https://127.0.0.1:4443"]);
  });

  it("redacts proxy credentials for logs", () => {
    expect(redactProxyUrl("http://user:secret@127.0.0.1:3128")).toBe("http://***@127.0.0.1:3128");
    expect(redactProxyUrl("http://127.0.0.1:3128")).toBe("http://127.0.0.1:3128");
  });

  it("prefers OUTBOUND_PROXY_URL over PROXY_LIST", () => {
    process.env.OUTBOUND_PROXY_URL = "http://127.0.0.1:3128";
    process.env.PROXY_LIST = "http://127.0.0.1:9999,http://127.0.0.1:8888";

    const selection = resolveOutboundProxySelection();

    expect(selection.mode).toBe("outbound_proxy_url");
    expect(selection.selectedProxyUrl).toBe("http://127.0.0.1:3128");
    expect(selection.proxies).toEqual(["http://127.0.0.1:3128"]);
  });

  it("builds playwright proxy settings and changes fingerprint when server changes", () => {
    process.env.PLAYWRIGHT_PROXY_ENABLED = "true";
    process.env.OUTBOUND_PROXY_URL = "http://127.0.0.1:3128";

    const first = resolvePlaywrightProxySettings();

    process.env.OUTBOUND_PROXY_URL = "http://127.0.0.1:9999";
    const second = resolvePlaywrightProxySettings();

    expect(first.enabled).toBe(true);
    expect(first.mode).toBe("outbound_proxy_url");
    expect(first.server).toBe("http://127.0.0.1:3128");
    expect(first.bypass).toBe("127.0.0.1,localhost");
    expect(second.server).toBe("http://127.0.0.1:9999");
    expect(first.fingerprint).not.toBe(second.fingerprint);
  });
});
