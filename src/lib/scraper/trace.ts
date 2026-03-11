import path from "node:path";
import { appendFile, mkdir } from "node:fs/promises";

type ScraperTraceEvent = {
  ts?: string;
  type: string;
  scanId?: string;
  provider?: string;
  endpoint?: string;
  attempt?: number;
  latencyMs?: number;
  queueWaitMs?: number;
  dbReadMs?: number;
  dbWriteMs?: number;
  batchSize?: number;
  data?: unknown;
};

const ensuredDirs = new Set<string>();

async function appendTraceLine(fullPath: string, payload: string) {
  const directory = path.dirname(fullPath);
  if (!ensuredDirs.has(directory)) {
    await mkdir(directory, { recursive: true });
    ensuredDirs.add(directory);
  }
  await appendFile(fullPath, payload, "utf8");
}

export function logScraperTrace(evt: ScraperTraceEvent) {
  try {
    const payload = {
      ts: evt.ts ?? new Date().toISOString(),
      type: evt.type,
      scanId: evt.scanId ?? null,
      provider: evt.provider ?? null,
      endpoint: evt.endpoint ?? null,
      attempt: typeof evt.attempt === "number" ? evt.attempt : null,
      latencyMs: typeof evt.latencyMs === "number" ? evt.latencyMs : null,
      queueWaitMs: typeof evt.queueWaitMs === "number" ? evt.queueWaitMs : null,
      dbReadMs: typeof evt.dbReadMs === "number" ? evt.dbReadMs : null,
      dbWriteMs: typeof evt.dbWriteMs === "number" ? evt.dbWriteMs : null,
      batchSize: typeof evt.batchSize === "number" ? evt.batchSize : null,
      data: evt.data ?? null,
    };

    if (process.env.SCRAPER_LOG_CONSOLE === "true") {
      console.info(`[SCRAPER] ${payload.type}`, payload);
    }

    const logFile = process.env.SCRAPER_LOG_FILE;
    if (typeof logFile === "string" && logFile.trim().length > 0) {
      const fullPath = path.isAbsolute(logFile) ? logFile : path.join(process.cwd(), logFile);
      void appendTraceLine(fullPath, JSON.stringify(payload) + "\n").catch(() => {
        // Never block product flows on debug logging.
      });
    }
  } catch {
    // Never block product flows on debug logging.
  }
}
