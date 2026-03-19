import "dotenv/config";

import http from "node:http";
import net from "node:net";
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/auth/password";
import {
  buildScraperKpiKey,
  computeScraperKpiSnapshot,
} from "../src/lib/scraper/metrics";
import puppeteer, { type Browser, type Page } from "puppeteer";
import Redis from "ioredis";

type Mode = "mock" | "live";

type ManagedProcess = {
  name: string;
  proc: ChildProcess;
  logs: string[];
  startedByScript: boolean;
};

type EnrichmentSnapshot = {
  unlockedCount: number;
  terminalCount: number;
  completedWithEmailCount: number;
  statuses: Array<{
    placeId: string;
    name: string;
    website: string | null;
    scrapeStatus: string;
    emailCount: number;
  }>;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function invariant(condition: any, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function parseMode(argv: string[]): Mode {
  const arg = argv.find((item) => item.startsWith("--mode="));
  const value = arg?.split("=")[1]?.trim().toLowerCase();
  if (!value || value === "mock") return "mock";
  if (value === "live") return "live";
  throw new Error(`Unsupported mode: ${value}. Use --mode=mock or --mode=live`);
}

function nowIso() {
  return new Date().toISOString();
}

function makeRunId(mode: Mode) {
  return `${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function keepTail(lines: string[], line: string, max = 500) {
  lines.push(line);
  if (lines.length > max) lines.splice(0, lines.length - max);
}

function spawnManaged(args: {
  name: string;
  cmd: string;
  cmdArgs: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  detached?: boolean;
}): ManagedProcess {
  const logs: string[] = [];
  const proc = spawn(args.cmd, args.cmdArgs, {
    cwd: args.cwd,
    env: args.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: args.detached ?? true,
    shell: process.platform === "win32",
  });

  proc.stdout?.on("data", (chunk: Buffer) => {
    keepTail(logs, chunk.toString("utf8"));
  });
  proc.stderr?.on("data", (chunk: Buffer) => {
    keepTail(logs, chunk.toString("utf8"));
  });

  return {
    name: args.name,
    proc,
    logs,
    startedByScript: true,
  };
}

function writeManagedLogs(proc: ManagedProcess, artifactsDir: string) {
  const file = path.join(artifactsDir, `${proc.name}.log.tail.txt`);
  writeFileSync(file, proc.logs.join(""), "utf8");
}

function stopManagedProcess(proc: ManagedProcess | null | undefined) {
  if (!proc || !proc.startedByScript) return;
  const pid = proc.proc.pid;
  if (!pid) return;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // ignore
  }
}

async function waitForPortOpen(args: { host: string; port: number; timeoutMs: number }) {
  const startedAt = Date.now();
  while (Date.now() - startedAt <= args.timeoutMs) {
    const open = await isPortOpen(args.host, args.port);
    if (open) return true;
    await sleep(500);
  }
  return false;
}

async function isPortOpen(host: string, port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = new net.Socket();
    const done = (value: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(1500);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
    socket.connect(port, host);
  });
}

function runCommandSync(args: { cmd: string; cmdArgs: string[]; cwd: string }) {
  return spawnSync(args.cmd, args.cmdArgs, {
    cwd: args.cwd,
    env: process.env,
    stdio: "pipe",
    encoding: "utf8",
  });
}

async function ensureRedisAndPostgres(workdir: string) {
  const redisOpen = await isPortOpen("127.0.0.1", 6379);
  const pgOpen = await isPortOpen("127.0.0.1", 5432);
  if (redisOpen && pgOpen) return { redisOpen: true, pgOpen: true, startedByScript: false };

  const variants: Array<{ cmd: string; cmdArgs: string[] }> = [
    { cmd: "docker", cmdArgs: ["compose", "up", "-d", "postgres", "redis"] },
    { cmd: "docker-compose", cmdArgs: ["up", "-d", "postgres", "redis"] },
  ];

  let started = false;
  for (const variant of variants) {
    const result = runCommandSync({
      cmd: variant.cmd,
      cmdArgs: variant.cmdArgs,
      cwd: workdir,
    });
    if (result.status === 0) {
      started = true;
      break;
    }
  }

  if (!started) {
    throw new Error("Redis/PostgreSQL erişilemedi ve docker compose ile başlatılamadı.");
  }

  const redisReady = await waitForPortOpen({ host: "127.0.0.1", port: 6379, timeoutMs: 45000 });
  const pgReady = await waitForPortOpen({ host: "127.0.0.1", port: 5432, timeoutMs: 45000 });
  invariant(redisReady && pgReady, "Docker başlatıldı ama Redis/PostgreSQL portları hazır değil.");
  return { redisOpen: redisReady, pgOpen: pgReady, startedByScript: true };
}

async function verifyPythonHealth() {
  const rootRes = await fetch("http://127.0.0.1:8000/");
  if (!rootRes.ok) throw new Error(`Python health failed: ${rootRes.status}`);
  const rootJson = await rootRes.json().catch(() => ({}));
  invariant(rootJson?.service === "contact-extractor", "Python service response mismatch.");

  const extractRes = await fetch("http://127.0.0.1:8000/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://www.iana.org/domains/reserved" }),
  });
  if (!extractRes.ok) throw new Error(`Python /extract failed: ${extractRes.status}`);
  const extractJson = await extractRes.json().catch(() => ({}));
  invariant(Array.isArray(extractJson?.emails), "Python /extract response is invalid.");
}

async function ensurePythonService(workdir: string, env: NodeJS.ProcessEnv) {
  const portOpen = await isPortOpen("127.0.0.1", 8000);
  let proc: ManagedProcess | null = null;

  if (!portOpen) {
    proc = spawnManaged({
      name: "python-service",
      cmd: "bash",
      cmdArgs: ["-lc", "./start-python.sh"],
      cwd: workdir,
      env,
      detached: true,
    });
  }

  const ready = await waitForPortOpen({ host: "127.0.0.1", port: 8000, timeoutMs: 45000 });
  if (!ready) {
    if (proc) stopManagedProcess(proc);
    throw new Error("Python service port 8000 hazır değil.");
  }

  await verifyPythonHealth();
  return proc;
}

async function getFreePort(preferred: number) {
  const tryListen = (port: number) =>
    new Promise<number>((resolve, reject) => {
      const server = net.createServer();
      server.unref();
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => {
        const addr = server.address();
        if (!addr || typeof addr === "string") {
          server.close(() => reject(new Error("Listen address could not be resolved")));
          return;
        }
        const selectedPort = addr.port;
        server.close(() => resolve(selectedPort));
      });
    });

  try {
    return await tryListen(preferred);
  } catch {
    return await tryListen(0);
  }
}

async function waitForHttp(url: string, timeoutMs: number) {
  const startedAt = Date.now();
  while (Date.now() - startedAt <= timeoutMs) {
    try {
      const res = await fetch(url, { redirect: "manual" as any });
      if (res.status >= 200 && res.status < 500) return;
    } catch {
      // ignore
    }
    await sleep(400);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function waitForHttpOrProcessExit(args: {
  url: string;
  timeoutMs: number;
  proc: ManagedProcess;
}) {
  const startedAt = Date.now();
  while (Date.now() - startedAt <= args.timeoutMs) {
    if (args.proc.proc.exitCode !== null) {
      throw new Error(`Process ${args.proc.name} exited early with code ${args.proc.proc.exitCode}.`);
    }
    try {
      const res = await fetch(args.url, { redirect: "manual" as any });
      if (res.status >= 200 && res.status < 500) return;
    } catch {
      // ignore
    }
    await sleep(400);
  }
  throw new Error(`Timeout waiting for ${args.url}`);
}

async function startMockWebsite() {
  const server = http.createServer((req, res) => {
    const rawUrl = req.url || "/";
    const safeRaw = rawUrl.replace(/\?.*$/, "");
    const parts = safeRaw.split("/").filter(Boolean);
    const id = (parts[parts.length - 1] || "root").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const mailA = `hello+${id}@iana.org`;
    const mailB = `sales+${id}@iana.org`;
    const mailC = `support+${id}@iana.org`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.statusCode = 200;

    if (safeRaw.startsWith("/contact/")) {
      res.end(`<!doctype html>
<html><body>
  <h1>Contact</h1>
  <p>Email: ${mailC}</p>
  <p>Secondary: ${mailB}</p>
</body></html>`);
      return;
    }

    res.end(`<!doctype html>
<html><body>
  <h1>Mock Biz</h1>
  <p>Email: ${mailA}</p>
  <p>Email2: ${mailB}</p>
  <a href="/contact/${encodeURIComponent(id)}">Contact</a>
</body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Mock website failed to start.");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

function setRedisDb(baseUrl: string, db: number) {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${db}`;
  return parsed.toString();
}

async function upsertE2EUser(args: {
  email: string;
  password: string;
  tier: "FREE" | "STARTER" | "PRO" | "BUSINESS";
  resetCredits: number;
}) {
  const passwordHash = await hashPassword(args.password);

  const user = await prisma.user.upsert({
    where: { email: args.email },
    update: {
      name: "PythonScraper E2E",
      passwordHash,
      emailVerified: new Date(),
      credits: args.resetCredits,
      subscriptionTier: args.tier,
      twoFactorEnabled: false,
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
      failedLoginCount: 0,
      lockUntil: null,
      apiKeyHash: null,
    },
    create: {
      name: "PythonScraper E2E",
      email: args.email,
      passwordHash,
      emailVerified: new Date(),
      credits: args.resetCredits,
      subscriptionTier: args.tier,
      twoFactorEnabled: false,
      twoFactorEmailEnabled: false,
      twoFactorTotpEnabled: false,
    },
    select: { id: true, email: true, credits: true, subscriptionTier: true },
  });

  await prisma.lead.deleteMany({ where: { userId: user.id } });
  await prisma.searchHistory.deleteMany({ where: { userId: user.id } });
  await prisma.creditTransaction.deleteMany({ where: { userId: user.id } });

  await prisma.user.update({
    where: { id: user.id },
    data: { credits: args.resetCredits },
  });

  return user;
}

async function waitForWorkerHeartbeat(redis: Redis, key: string, timeoutMs: number) {
  const startedAt = Date.now();
  while (Date.now() - startedAt <= timeoutMs) {
    const heartbeat = await redis.get(key);
    if (heartbeat) return heartbeat;
    await sleep(500);
  }
  return null;
}

async function selectCountry(page: Page, countryCode: string) {
  const selector = 'select[aria-label="Ulke"], select[aria-label="Ülke"]';
  await page.waitForSelector(selector, { timeout: 120000 });
  const selected = await page.select(selector, countryCode);
  invariant(selected.length > 0, `Country option not found: ${countryCode}`);
}

async function typeKeyword(page: Page, keyword: string) {
  const selectors = [
    'input[placeholder*="Hangi sektoru"]',
    'input[placeholder*="Hangi sektörü"]',
    'input[placeholder*="Spor Salonu"]',
  ];
  const selector = await waitForAnySelector(page, selectors, 120000);
  await page.click(selector, { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type(selector, keyword, { delay: 8 });
}

async function waitForAnySelector(page: Page, selectors: string[], timeoutMs: number) {
  const startedAt = Date.now();

  while (Date.now() - startedAt <= timeoutMs) {
    for (const selector of selectors) {
      const handle = await page.$(selector);
      if (handle) {
        await handle.dispose();
        return selector;
      }
    }
    await sleep(250);
  }

  throw new Error(`Timeout waiting for selectors: ${selectors.join(", ")}`);
}

async function submitSearch(page: Page) {
  await page.click('button[type="submit"]');
}

async function waitForSearchResults(page: Page, timeoutMs: number) {
  await page.waitForFunction(() => {
    const text = document.body.textContent || "";
    if (text.includes("Sistem Hatası")) return true;
    const actionButtons = Array.from(document.querySelectorAll("button"));
    return actionButtons.some((btn) => {
      const t = (btn.textContent || "").trim();
      return t === "MAİL BUL" || t === "HAZIR";
    });
  }, { timeout: timeoutMs });
}

async function countUnlockButtons(page: Page) {
  return page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll("button"));
    return buttons.filter((btn) => (btn.textContent || "").trim() === "MAİL BUL").length;
  });
}

async function clickUnlockButtons(page: Page, maxCount: number) {
  return page.evaluate((max) => {
    const rows = Array.from(document.querySelectorAll("tbody tr"));
    const withWebsite: HTMLButtonElement[] = [];
    const allButtons: HTMLButtonElement[] = [];

    for (const row of rows) {
      const btn = Array.from(row.querySelectorAll("button")).find(
        (button) => (button.textContent || "").trim() === "MAİL BUL"
      ) as HTMLButtonElement | undefined;
      if (!btn) continue;
      allButtons.push(btn);
      if (row.querySelector('a[href^="http"]')) withWebsite.push(btn);
    }

    const seen = new Set<HTMLButtonElement>();
    const ordered = [...withWebsite, ...allButtons].filter((btn) => {
      if (seen.has(btn)) return false;
      seen.add(btn);
      return true;
    });
    const targets = ordered.slice(0, max);

    for (const btn of targets) btn.click();

    return {
      clicked: targets.length,
      totalUnlockButtons: allButtons.length,
      websiteUnlockButtons: withWebsite.length,
    };
  }, maxCount);
}

async function waitForAnyReadyBadge(page: Page, timeoutMs: number) {
  await page.waitForFunction(() => {
    const buttons = Array.from(document.querySelectorAll("button"));
    return buttons.some((btn) => (btn.textContent || "").trim() === "HAZIR");
  }, { timeout: timeoutMs });
}

async function setIncludeEmails(page: Page) {
  await page.evaluate(() => {
    const label = Array.from(document.querySelectorAll("label")).find((item) =>
      (item.textContent || "").includes("Mailleri Dahil Et")
    );
    const input = label?.querySelector("input[type='checkbox']") as HTMLInputElement | null;
    if (input && !input.checked) input.click();
  });
}

async function clickCsvExport(page: Page) {
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll("button")).find(
      (item) => (item.textContent || "").trim() === "CSV"
    ) as HTMLButtonElement | undefined;
    button?.click();
  });
}

async function waitForExportJobId(page: Page, timeoutMs: number) {
  await page.waitForFunction(() => {
    const text = document.body.textContent || "";
    const textMatch = text.match(/export-[a-z0-9-]{8,}/i);
    if (textMatch) return true;

    const anchors = Array.from(document.querySelectorAll("a"));
    return anchors.some((anchor) => {
      const href = anchor.getAttribute("href") || "";
      return /\/api\/exports\/[^/?#]+/i.test(href);
    });
  }, { timeout: timeoutMs });

  const jobId = await page.evaluate(() => {
    const text = document.body.textContent || "";
    const textMatch = text.match(/export-[a-z0-9-]{8,}/i);
    if (textMatch?.[0]) return textMatch[0];

    const anchors = Array.from(document.querySelectorAll("a"));
    for (const anchor of anchors) {
      const href = anchor.getAttribute("href") || "";
      const m = href.match(/\/api\/exports\/([^/?#]+)/i);
      if (m?.[1]) return m[1];
    }
    return null;
  });

  invariant(Boolean(jobId), "Export job id bulunamadı.");
  return jobId as string;
}

async function waitForExportStatus(page: Page, jobId: string, timeoutMs: number) {
  const startedAt = Date.now();
  while (Date.now() - startedAt <= timeoutMs) {
    const state = await page.evaluate(async (id) => {
      try {
        const res = await fetch(`/api/exports/${id}`, { cache: "no-store" });
        const data = await res.json();
        return {
          httpStatus: res.status,
          status: String(data?.status || ""),
          error: data?.error || null,
        };
      } catch (error: any) {
        return {
          httpStatus: 0,
          status: "",
          error: error?.message || "network error",
        };
      }
    }, jobId);

    if (state.status === "completed") return state;
    if (state.status === "failed") {
      throw new Error(`Export failed for ${jobId}: ${state.error || "unknown error"}`);
    }

    await sleep(1200);
  }

  throw new Error(`Export status timeout for ${jobId}`);
}

async function getExportDownloadMeta(page: Page, jobId: string) {
  return page.evaluate(() => {
    const anchor = Array.from(document.querySelectorAll("a")).find((item) => {
      const href = item.getAttribute("href") || "";
      return href.includes("/api/exports/") && (item.textContent || "").toLowerCase().includes("indir");
    });
    const href = anchor?.getAttribute("href") || null;
    return { href };
  }).then((meta) => {
    if (meta.href) return meta;
    return { href: `/api/exports/${jobId}?download=true` };
  });
}

async function fetchExportViaPage(page: Page, href: string) {
  return page.evaluate(async (downloadHref) => {
    const res = await fetch(downloadHref);
    const text = await res.text();
    return {
      status: res.status,
      contentType: res.headers.get("content-type"),
      length: text.length,
      sample: text.slice(0, 20000),
    };
  }, href);
}

async function pollEnrichment(userId: string, timeoutMs: number): Promise<EnrichmentSnapshot> {
  const startedAt = Date.now();
  let snapshot: EnrichmentSnapshot = {
    unlockedCount: 0,
    terminalCount: 0,
    completedWithEmailCount: 0,
    statuses: [],
  };

  while (Date.now() - startedAt <= timeoutMs) {
    const leads = await prisma.lead.findMany({
      where: { userId, emailUnlocked: true },
      select: {
        place: {
          select: {
            googleId: true,
            name: true,
            website: true,
            emails: true,
            scrapeStatus: true,
          },
        },
      },
    });

    const statuses = leads.map((lead) => ({
      placeId: lead.place.googleId,
      name: lead.place.name,
      website: lead.place.website,
      scrapeStatus: lead.place.scrapeStatus,
      emailCount: Array.isArray(lead.place.emails) ? lead.place.emails.length : 0,
    }));

    const terminalCount = statuses.filter((item) =>
      ["COMPLETED", "FAILED", "SKIPPED"].includes(item.scrapeStatus)
    ).length;
    const completedWithEmailCount = statuses.filter(
      (item) => item.scrapeStatus === "COMPLETED" && item.emailCount > 0
    ).length;

    snapshot = {
      unlockedCount: statuses.length,
      terminalCount,
      completedWithEmailCount,
      statuses,
    };

    if (terminalCount > 0) return snapshot;
    await sleep(1500);
  }

  return snapshot;
}

async function runSearchWithFallback(args: {
  page: Page;
  mode: Mode;
  runId: string;
  artifactsDir: string;
}) {
  const keywords =
    args.mode === "mock"
      ? [`python-scraper-mock-${args.runId}`]
      : ["doner", "pizza", "kuafor"];

  const attempts: Array<{ keyword: string; unlockButtons: number }> = [];
  let chosenKeyword: string | null = null;
  let finalUnlockButtonCount = 0;

  for (const keyword of keywords) {
    await typeKeyword(args.page, keyword);
    await submitSearch(args.page);
    await waitForSearchResults(args.page, 120000);
    await sleep(600);

    const unlockButtons = await countUnlockButtons(args.page);
    attempts.push({ keyword, unlockButtons });

    const shot = path.join(args.artifactsDir, `search-${keyword.replace(/[^a-zA-Z0-9_-]/g, "_")}.png`);
    await args.page.screenshot({ path: shot, fullPage: true });

    if (unlockButtons > 0) {
      chosenKeyword = keyword;
      finalUnlockButtonCount = unlockButtons;
      break;
    }
  }

  return {
    attempts,
    chosenKeyword,
    unlockButtons: finalUnlockButtonCount,
  };
}

async function runUnauthorizedChecks(baseUrl: string) {
  const [jobsRes, exportRes] = await Promise.all([
    fetch(`${baseUrl}/api/jobs/unauth-smoke-id`),
    fetch(`${baseUrl}/api/exports/unauth-smoke-id`),
  ]);
  return {
    jobsStatus: jobsRes.status,
    exportStatus: exportRes.status,
  };
}

async function runE2E(args: {
  mode: Mode;
  runId: string;
  workdir: string;
  artifactsDir: string;
  redisUrl: string;
  heartbeatKey: string;
  user: { id: string; email: string };
  password: string;
  mockWebsiteBase: string | null;
}) {
  const port = await getFreePort(3100);
  const baseUrl = `http://127.0.0.1:${port}`;

  const baseEnv: NodeJS.ProcessEnv = {
    ...process.env,
    REDIS_URL: args.redisUrl,
    WORKER_HEARTBEAT_KEY: args.heartbeatKey,
    WORKER_HEARTBEAT_INTERVAL_MS: "5000",
    WORKER_HEARTBEAT_TTL_MS: "15000",
    BACKGROUND_WORKER_ENABLED: "true",
    NEXTAUTH_URL: baseUrl,
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    NEXT_TELEMETRY_DISABLED: "1",
    DEEP_SEARCH_PAGE_SIZE: "30",
    DEEP_SEARCH_MAX_PAGES: "5",
    DEEP_SEARCH_BUSINESS_GRID_SIZE: "1",
    DEEP_SEARCH_BUSINESS_MAX_PAGES_PER_GRID: "1",
    GOOGLE_PLACES_MOCK: args.mode === "mock" ? "1" : "0",
    GOOGLE_PLACES_MOCK_WEBSITE_BASE: args.mode === "mock" ? (args.mockWebsiteBase || "") : "",
    SCRAPER_PROVIDER: process.env.SCRAPER_PROVIDER || "python",
    SCRAPER_RELEASE_TAG: `e2e-${args.runId}`,
  };

  const redis = new Redis(args.redisUrl);

  const devProc = spawnManaged({
    name: "next-dev",
    cmd: "npm",
    cmdArgs: ["run", "dev", "--", "--port", String(port), "--hostname", "127.0.0.1"],
    cwd: args.workdir,
    env: baseEnv,
    detached: true,
  });

  let workerProc: ManagedProcess | null = null;
  let browser: Browser | null = null;

  try {
    try {
      await waitForHttpOrProcessExit({
        url: baseUrl,
        timeoutMs: 120000,
        proc: devProc,
      });
    } catch (error) {
      const joinedLogs = devProc.logs.join("");
      if (joinedLogs.includes("Unable to acquire lock at")) {
        throw new Error(
          "Another `next dev` process is already running (.next/dev/lock). Stop existing dev server(s) and rerun verification."
        );
      }
      throw error;
    }

    const heartbeatBefore = await redis.get(args.heartbeatKey);
    if (!heartbeatBefore) {
      workerProc = spawnManaged({
        name: "worker",
        cmd: "npm",
        cmdArgs: ["run", "dev:worker"],
        cwd: args.workdir,
        env: baseEnv,
        detached: true,
      });
    }

    const hb = await waitForWorkerHeartbeat(redis, args.heartbeatKey, 120000);
    invariant(Boolean(hb), "Worker heartbeat bulunamadı.");

    browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 960, deviceScaleFactor: 2 });

    await page.goto(`${baseUrl}/auth/signin`, { waitUntil: "domcontentloaded" });
    await page.type('input[type="email"]', args.user.email, { delay: 10 });
    await page.type('input[type="password"]', args.password, { delay: 10 });
    await page.click('button[type="submit"]');
    await page.waitForFunction(() => location.pathname.startsWith("/dashboard"), { timeout: 120000 });
    await waitForAnySelector(
      page,
      ['select[aria-label="Ulke"]', 'select[aria-label="Ülke"]'],
      120000,
    );

    await page.screenshot({ path: path.join(args.artifactsDir, "01-login-dashboard.png"), fullPage: true });

    await selectCountry(page, "TR");
    const search = await runSearchWithFallback({
      page,
      mode: args.mode,
      runId: args.runId,
      artifactsDir: args.artifactsDir,
    });

    invariant(Boolean(search.chosenKeyword), "Arama sonrası MAİL BUL butonu bulunamadı.");

    const clicked = await clickUnlockButtons(page, args.mode === "mock" ? 2 : 1);
    invariant(clicked.clicked > 0, "MAİL BUL tıklaması yapılamadı.");
    await waitForAnyReadyBadge(page, 60000);

    await page.screenshot({ path: path.join(args.artifactsDir, "02-after-unlock.png"), fullPage: true });

    const enrichment = await pollEnrichment(args.user.id, 150000);
    invariant(enrichment.unlockedCount > 0, "Unlock sonrası unlocked lead bulunamadı.");

    if (args.mode === "mock") {
      await setIncludeEmails(page);
    }
    await clickCsvExport(page);
    const exportJobId = await waitForExportJobId(page, 90000);
    const exportState = await waitForExportStatus(
      page,
      exportJobId,
      args.mode === "mock" ? 300000 : 180000
    );

    const exportMeta = await getExportDownloadMeta(page, exportJobId);
    invariant(Boolean(exportMeta.href), "Export download link bulunamadı.");

    const exportFetch = await fetchExportViaPage(page, exportMeta.href!);
    await page.screenshot({ path: path.join(args.artifactsDir, "03-export-ready.png"), fullPage: true });

    const authChecks = await runUnauthorizedChecks(baseUrl);
    const jobOwnerKeys = await redis.keys("job:*:userId");

    const warnings: string[] = [];
    let pass = true;
    const scraperProvider = (baseEnv.SCRAPER_PROVIDER || "crawlbot").toLowerCase();
    const scraperReleaseTag = baseEnv.SCRAPER_RELEASE_TAG || `e2e-${args.runId}`;
    const kpiKey = buildScraperKpiKey(scraperReleaseTag, scraperProvider);
    const kpiRaw = await redis.hgetall(kpiKey);
    const kpiSnapshot = computeScraperKpiSnapshot({
      releaseTag: scraperReleaseTag,
      provider: scraperProvider,
      counters: {
        completedJobs: Number(kpiRaw.completed_jobs || 0),
        jobsWithEmail: Number(kpiRaw.jobs_with_email || 0),
        foundEmailCount: Number(kpiRaw.found_email_count || 0),
        validEmailCount: Number(kpiRaw.valid_email_count || 0),
        estimatedCostUsdTotal: Number(kpiRaw.estimated_cost_usd_total || 0),
        firstEmailLatencyMsSum: Number(kpiRaw.first_email_latency_ms_sum || 0),
        firstEmailLatencyMsCount: Number(kpiRaw.first_email_latency_ms_count || 0),
        retryAttemptsTotal: Number(kpiRaw.retry_attempts_total || 0),
        retryWasteTotal: Number(kpiRaw.retry_waste_total || 0),
      },
    });
    const minEmailFoundRate = Number(process.env.KPI_MIN_EMAIL_FOUND_RATE || 0);
    const minValidEmailRate = Number(process.env.KPI_MIN_VALID_EMAIL_RATE || 0);
    const maxCostPerValid = Number(process.env.KPI_MAX_CRAWL_COST_PER_VALID || Number.POSITIVE_INFINITY);
    const maxRetryWasteRate = Number(process.env.KPI_MAX_RETRY_WASTE_RATE || 0.08);

    if (authChecks.jobsStatus !== 401 || authChecks.exportStatus !== 401) {
      pass = false;
    }

    if (jobOwnerKeys.length === 0) {
      pass = false;
    }

    if (exportFetch.status !== 200) {
      pass = false;
    }

    if (kpiSnapshot.counters.completedJobs < 1) {
      pass = false;
      warnings.push("KPI: completed_jobs 1'den küçük, scrape metrikleri toplanmamış görünüyor.");
    }
    if (kpiSnapshot.emailFoundRate < minEmailFoundRate) {
      pass = false;
      warnings.push(
        `KPI: email_found_rate düşük (${kpiSnapshot.emailFoundRate} < ${minEmailFoundRate}).`
      );
    }
    if (kpiSnapshot.validEmailRate < minValidEmailRate) {
      pass = false;
      warnings.push(
        `KPI: valid_email_rate düşük (${kpiSnapshot.validEmailRate} < ${minValidEmailRate}).`
      );
    }
    if (kpiSnapshot.crawlCostPerValidEmail > maxCostPerValid) {
      pass = false;
      warnings.push(
        `KPI: crawl_cost_per_valid_email yüksek (${kpiSnapshot.crawlCostPerValidEmail} > ${maxCostPerValid}).`
      );
    }
    if (kpiSnapshot.retryWasteRate > maxRetryWasteRate) {
      pass = false;
      warnings.push(
        `KPI: retry_waste_rate yüksek (${kpiSnapshot.retryWasteRate} > ${maxRetryWasteRate}).`
      );
    }

    if (args.mode === "mock") {
      if (enrichment.completedWithEmailCount < 1) pass = false;
      if (!exportFetch.sample.includes("@iana.org")) pass = false;
    } else {
      if (enrichment.terminalCount < 1) pass = false;
      if (enrichment.completedWithEmailCount < 1) {
        warnings.push("Canlı smoke: terminal sonuca ulaşıldı ancak email bulunan COMPLETED kayıt çıkmadı.");
      }
    }

    return {
      pass,
      warnings,
      baseUrl,
      search,
      clickedUnlocks: clicked,
      enrichment,
      export: {
        jobId: exportJobId,
        state: exportState.status,
        href: exportMeta.href,
        status: exportFetch.status,
        contentType: exportFetch.contentType,
        length: exportFetch.length,
        hasAtSign: exportFetch.sample.includes("@"),
        hasIanaEmail: exportFetch.sample.includes("@iana.org"),
      },
      security: authChecks,
      queue: {
        searchJobOwnerKeyCount: jobOwnerKeys.length,
      },
      kpiSnapshot,
    };
  } finally {
    if (browser) await browser.close().catch(() => { });
    stopManagedProcess(workerProc);
    stopManagedProcess(devProc);

    writeManagedLogs(devProc, args.artifactsDir);
    if (workerProc) writeManagedLogs(workerProc, args.artifactsDir);

    await redis.quit().catch(() => { });
  }
}

async function run() {
  const mode = parseMode(process.argv.slice(2));
  const runId = makeRunId(mode);
  const workdir = process.cwd();
  const artifactsDir = path.join(workdir, "tmp", "e2e-scraper", runId);
  mkdirSync(artifactsDir, { recursive: true });

  const summaryBase: any = {
    runId,
    mode,
    startedAt: nowIso(),
    pass: false,
    warnings: [] as string[],
  };

  let pythonProc: ManagedProcess | null = null;
  let mockWebsite: Awaited<ReturnType<typeof startMockWebsite>> | null = null;

  try {
    const infra = await ensureRedisAndPostgres(workdir);
    summaryBase.infra = {
      postgresReady: infra.pgOpen,
      redisReady: infra.redisOpen,
      infraStartedByScript: infra.startedByScript,
    };

    pythonProc = await ensurePythonService(workdir, process.env);
    summaryBase.infra.pythonService = "ready";

    mockWebsite = mode === "mock" ? await startMockWebsite() : null;

    const userEmail = "e2e@zakrom.pro";
    const userPassword = "ZakromE2E123!";
    const user = await upsertE2EUser({
      email: userEmail,
      password: userPassword,
      tier: "BUSINESS",
      resetCredits: 25000,
    });

    const baseRedisUrl = process.env.REDIS_URL || "redis://localhost:6379";
    const isolatedRedisUrl = setRedisDb(baseRedisUrl, 14);
    const heartbeatKey = `worker:heartbeat:e2e:${runId}`;

    summaryBase.user = { id: user.id, email: user.email, tier: user.subscriptionTier };
    summaryBase.infra.redisUrl = isolatedRedisUrl;
    summaryBase.infra.heartbeatKey = heartbeatKey;
    summaryBase.mockWebsiteBase = mockWebsite?.baseUrl || null;

    const result = await runE2E({
      mode,
      runId,
      workdir,
      artifactsDir,
      redisUrl: isolatedRedisUrl,
      heartbeatKey,
      user: { id: user.id, email: userEmail },
      password: userPassword,
      mockWebsiteBase: mockWebsite?.baseUrl || null,
    });

    summaryBase.pass = result.pass;
    summaryBase.warnings = result.warnings;
    summaryBase.result = result;
  } catch (error: any) {
    summaryBase.pass = false;
    summaryBase.error = error?.message || String(error);
  } finally {
    if (mockWebsite) await mockWebsite.close().catch(() => { });
    if (pythonProc) {
      stopManagedProcess(pythonProc);
      writeManagedLogs(pythonProc, artifactsDir);
    }
    await prisma.$disconnect().catch(() => { });
  }

  summaryBase.finishedAt = nowIso();
  const summaryPath = path.join(artifactsDir, "summary.json");
  writeFileSync(summaryPath, JSON.stringify(summaryBase, null, 2), "utf8");

  console.log(`[e2e-scraper] Mode: ${mode}`);
  console.log(`[e2e-scraper] Artifacts: ${artifactsDir}`);
  console.log(`[e2e-scraper] Summary: ${summaryPath}`);
  console.log(`[e2e-scraper] PASS: ${summaryBase.pass ? "true" : "false"}`);
  if (Array.isArray(summaryBase.warnings) && summaryBase.warnings.length > 0) {
    for (const warning of summaryBase.warnings) {
      console.log(`[e2e-scraper] WARNING: ${warning}`);
    }
  }

  if (!summaryBase.pass) {
    process.exit(1);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
