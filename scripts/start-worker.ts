import "dotenv/config";
import { redis } from "../src/lib/redis";
import { validateScrapeProviderConfig } from "../src/lib/scraper/provider-factory";
import { validateDatabaseRoleConfig } from "../src/lib/db/role-separated-prisma";

process.env.DATABASE_RUNTIME_ROLE = process.env.DATABASE_RUNTIME_ROLE || "worker";
if (!process.env.DATABASE_URL && process.env.DATABASE_URL_WORKER) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_WORKER;
}

function parsePositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

const HEARTBEAT_KEY = process.env.WORKER_HEARTBEAT_KEY || "worker:heartbeat:main";
const HEARTBEAT_INTERVAL_MS = parsePositiveInt(process.env.WORKER_HEARTBEAT_INTERVAL_MS, 5000);
const HEARTBEAT_TTL_MS = parsePositiveInt(process.env.WORKER_HEARTBEAT_TTL_MS, 15000);
const HEARTBEAT_TTL_SECONDS = Math.max(1, Math.ceil(HEARTBEAT_TTL_MS / 1000));

async function writeHeartbeat() {
  await redis.set(
    HEARTBEAT_KEY,
    JSON.stringify({
      ts: new Date().toISOString(),
      pid: process.pid,
    }),
    "EX",
    HEARTBEAT_TTL_SECONDS
  );
}

async function main() {
  try {
    validateScrapeProviderConfig({ strict: true });
    validateDatabaseRoleConfig("worker");
  } catch (error: any) {
    console.error("[Worker] Startup preflight failed:", error?.message || error);
    process.exit(1);
  }

  const [{ default: searchWorker }, { default: exportWorker }, { default: enrichmentWorker }, { default: visualExportWorker }] =
    await Promise.all([
      import("../src/lib/worker/search-worker"),
      import("../src/lib/worker/export-worker"),
      import("../src/lib/worker/enrichment-worker"),
      import("../src/lib/worker/visual-export-worker"),
    ]);

  console.log("[Worker] Starting Background Job Processors...");
  const workers = [searchWorker, exportWorker, enrichmentWorker, visualExportWorker];
  for (const worker of workers) {
    if (!worker) {
      console.error("[Worker] Failed to initialize a worker.");
      continue;
    }
    console.log(`[Worker] Listening to queue: ${worker.name}`);
  }

  const heartbeatTimer = setInterval(() => {
    writeHeartbeat().catch((error) => {
      console.error("[Worker] Failed to write heartbeat:", error);
    });
  }, HEARTBEAT_INTERVAL_MS);

  await writeHeartbeat().catch((error) => {
    console.error("[Worker] Initial heartbeat failed:", error);
  });

  const shutdown = async (signal: "SIGTERM" | "SIGINT") => {
    console.log(`[Worker] ${signal} received. Closing workers...`);
    clearInterval(heartbeatTimer);
    try {
      await redis.del(HEARTBEAT_KEY);
    } catch {
      // ignore
    }
    for (const worker of workers) {
      await worker?.close();
    }
    await redis.quit().catch(() => { });
    process.exit(0);
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
}

main().catch(async (error) => {
  console.error("[Worker] Fatal startup error:", error);
  try {
    await redis.quit();
  } catch {
    // ignore
  }
  process.exit(1);
});
