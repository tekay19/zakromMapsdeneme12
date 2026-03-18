import path from "node:path";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";

export type ProxyLogSnapshot = {
  size: number;
  lineCount: number;
};

export function getRepoRoot() {
  return path.resolve(__dirname, "..");
}

export function getProxyLogPath() {
  const logsDir = path.join(getRepoRoot(), ".logs");
  const fallback = path.join(logsDir, "3proxy.log");
  if (!existsSync(logsDir)) {
    return fallback;
  }

  const candidates = readdirSync(logsDir)
    .filter((name) => /^3proxy\.log(\.\d{4}\.\d{2}\.\d{2})?$/.test(name))
    .map((name) => {
      const fullPath = path.join(logsDir, name);
      return {
        fullPath,
        mtimeMs: statSync(fullPath).mtimeMs,
      };
    })
    .sort((left, right) => right.mtimeMs - left.mtimeMs);

  return candidates[0]?.fullPath || fallback;
}

export function readProxyLogSnapshot(logPath = getProxyLogPath()): ProxyLogSnapshot {
  if (!existsSync(logPath)) {
    return { size: 0, lineCount: 0 };
  }

  const content = readFileSync(logPath, "utf8");
  const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).filter(Boolean).length;
  return {
    size: Buffer.byteLength(content),
    lineCount,
  };
}

export async function waitForProxyLogGrowth(
  before: ProxyLogSnapshot,
  logPath = getProxyLogPath(),
  timeoutMs = 10_000
) {
  const startedAt = Date.now();

  while (Date.now() - startedAt <= timeoutMs) {
    const after = readProxyLogSnapshot(logPath);
    if (after.size > before.size || after.lineCount > before.lineCount) {
      return after;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  throw new Error(`3proxy log did not grow within ${timeoutMs}ms (${logPath}).`);
}
