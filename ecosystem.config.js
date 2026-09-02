/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");

const APP_DIR = process.env.APP_DIR || "/opt/zakrom";
const PYTHON_VENV_DIR = process.env.PYTHON_VENV_DIR || path.join(APP_DIR, "python-service", ".venv");
const PYTHON_BIN = process.env.PYTHON_BIN || path.join(PYTHON_VENV_DIR, "bin", "python");
// Only nginx (127.0.0.1) should reach the app server: it is what sets the trusted
// X-Real-IP header. Binding to all interfaces would let clients bypass it.
const WEB_BIND_HOST = process.env.WEB_BIND_HOST || process.env.HOSTNAME || "127.0.0.1";
const WEB_PORT = Number(process.env.PORT || 3001);
const PUBLIC_URL = process.env.PUBLIC_URL || process.env.APP_URL || process.env.NEXTAUTH_URL || "http://89.167.7.159";
const PYTHON_BIND_HOST = process.env.PYTHON_BIND_HOST || "127.0.0.1";
const PYTHON_PORT = Number(process.env.PYTHON_PORT || 8000);
const PYTHON_ENTRY =
  process.env.PYTHON_ENTRY || `-m uvicorn main:app --host ${PYTHON_BIND_HOST} --port ${PYTHON_PORT}`;

/**
 * PM2 Ecosystem Config
 * Kullanım: pm2 start ecosystem.config.js
 */
module.exports = {
  apps: [
    {
      name: "zakrom-proxy",
      script: "node",
      args: "scripts/start-local-proxy.js",
      cwd: APP_DIR,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "128M",
      env: {
        THREEPROXY_LISTEN_HOST: process.env.THREEPROXY_LISTEN_HOST || "127.0.0.1",
        THREEPROXY_PORT: process.env.THREEPROXY_PORT || "3128",
      },
      error_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-proxy-error.log") : "/home/deploy/.pm2/logs/zakrom-proxy-error.log",
      out_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-proxy-out.log") : "/home/deploy/.pm2/logs/zakrom-proxy-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },

    // ─────────────────────────────────────────
    // 1. Next.js Web Sunucusu (port 3001)
    // ─────────────────────────────────────────
    {
      name: "zakrom-web",
      script: "node_modules/.bin/next",
      args: `start -H ${WEB_BIND_HOST} -p ${WEB_PORT}`,
      cwd: APP_DIR,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        HOSTNAME: WEB_BIND_HOST,
        WEB_BIND_HOST,
        PORT: WEB_PORT,
        DATABASE_RUNTIME_ROLE: "web",
        DATABASE_URL_WEB: process.env.DATABASE_URL_WEB || process.env.DATABASE_URL,
        DATABASE_URL_PUBLIC_API: process.env.DATABASE_URL_PUBLIC_API || process.env.DATABASE_URL_WEB || process.env.DATABASE_URL,
        DATABASE_URL: process.env.DATABASE_URL_WEB || process.env.DATABASE_URL,
        PUBLIC_API_DB_ROLE_STRICT: "false",
        DATABASE_ROLE_SEPARATION_ENFORCED: "false",
        SCRAPER_PROVIDER: "python",
        PYTHON_SERVICE_URL: process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000",
        NEXTAUTH_URL: process.env.NEXTAUTH_URL || PUBLIC_URL,
        APP_URL: process.env.APP_URL || process.env.NEXTAUTH_URL || PUBLIC_URL,
        PUBLIC_URL,
        NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || process.env.NEXTAUTH_URL || PUBLIC_URL,
        NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || process.env.NEXTAUTH_URL || PUBLIC_URL,
        NEXT_PUBLIC_ENABLE_STRIPE_MOCK: process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK || "false",
        STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || "",
        STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || "",
        STRIPE_STARTER_PRICE_ID: process.env.STRIPE_STARTER_PRICE_ID || "",
        STRIPE_PRO_PRICE_ID: process.env.STRIPE_PRO_PRICE_ID || "",
        STRIPE_BUSINESS_PRICE_ID: process.env.STRIPE_BUSINESS_PRICE_ID || "",
        STRIPE_TOPUP_1000_PRICE_ID: process.env.STRIPE_TOPUP_1000_PRICE_ID || "",
        STRIPE_TOPUP_5000_PRICE_ID: process.env.STRIPE_TOPUP_5000_PRICE_ID || "",
        STRIPE_TOPUP_20000_PRICE_ID: process.env.STRIPE_TOPUP_20000_PRICE_ID || "",
        DASHBOARD_SEARCH_SOURCE_DEFAULT: "default",
        NEXT_PUBLIC_SEARCH_SOURCE_DEFAULT: "default",
        ALLOW_EXPLORE_PAGINATION: "false",
        GOOGLE_PLACES_FIELD_PROFILE_DEFAULT: "lite",
        GOOGLE_PLACES_MAX_CONCURRENCY: 12,
        GOOGLE_PLACES_FETCH_TIMEOUT_MS: 9000,
        NEGATIVE_CACHE_ENABLED: "true",
        DEEP_PREFILL_ADAPTIVE_ENABLED: "true",
        DEEP_SEARCH_API_BUDGET_CAP: 36,
        DEEP_SEARCH_PREFILL_PAGES_CAP: 6,
        MAX_API_CALLS_PER_SEARCH: 48,
        PRISMA_QUERY_LOG: "false",
        NEXT_PUBLIC_SEARCH_JOB_POLL_MS: 2500,
        NEXT_PUBLIC_SEARCH_JOB_POLL_HIDDEN_MS: 8000,
        NEXT_PUBLIC_UNLOCK_POLL_INTERVAL_MS: 12000,
        NEXT_PUBLIC_UNLOCK_ENRICH_SYNC_EVERY_POLLS: 12,
        NEXT_PUBLIC_UNLOCK_SSE_BATCH_MS: 800,
        NEXT_PUBLIC_WIDE_DISCOVERY_ENABLED: "true",
        WIDE_DISCOVERY_ENABLED: "true",
        WIDE_DISCOVERY_CANARY_PERCENT: 10,
        SECURITY_RLS_ENABLED: "true",
        API_V1_KEY_SCOPE_ENFORCED: "true",
        API_V1_REQUIRE_IDEMPOTENCY: "true",
        API_V1_REQUIRED_SCOPE: "search:read",
        SSE_GUARD_ENABLED: "true",
        SSE_MAX_CONNECTIONS_PER_USER: 3,
        SSE_IDLE_TIMEOUT_MS: 120000,
        SCRAPER_SSRF_GUARD_ENABLED: "true",
        SECURITY_CSP_NONCE_ENABLED: "true",
        SECURITY_CSP_REPORT_ONLY: process.env.SECURITY_CSP_REPORT_ONLY || "false",
        SECURITY_ANTIBOT_ENABLED: process.env.SECURITY_ANTIBOT_ENABLED || "true",
        SECURITY_ANTIBOT_PROXYCHECK_KEY: process.env.SECURITY_ANTIBOT_PROXYCHECK_KEY || "",
        SECURITY_ANTIBOT_ALLOWLIST_IPS: process.env.SECURITY_ANTIBOT_ALLOWLIST_IPS || "127.0.0.1,::1",
        SECURITY_ANTIBOT_CACHE_TTL_SEC: process.env.SECURITY_ANTIBOT_CACHE_TTL_SEC || "21600",
        SECURITY_ANTIBOT_TIMEOUT_MS: process.env.SECURITY_ANTIBOT_TIMEOUT_MS || "1200",
        SECURITY_ANTIBOT_TRUST_CDN_HEADERS: process.env.SECURITY_ANTIBOT_TRUST_CDN_HEADERS || "false",
        SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR: process.env.SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR || "false",
        SECURITY_ANTIBOT_EXCLUDED_PATH_PREFIXES:
          process.env.SECURITY_ANTIBOT_EXCLUDED_PATH_PREFIXES ||
          "/api/webhooks,/api/security/csp-report,/api/v1,/api/jobs,/api/exports,/api/visual-exports",
        SECURITY_ANTIBOT_PROTECTED_API_PREFIXES:
          process.env.SECURITY_ANTIBOT_PROTECTED_API_PREFIXES ||
          "/api/auth,/api/account,/api/dashboard,/api/admin",
        SECURITY_RUNTIME_TAMPER_GUARD_ENABLED: "true",
        RUNTIME_TAMPER_API_CALLS_P95_THRESHOLD: 60,
        RUNTIME_TAMPER_DEEP_PREFILL_5M_THRESHOLD: 120,
        RUNTIME_TAMPER_RETRY_WASTE_THRESHOLD: 0.15,
        RUNTIME_TAMPER_FAIL_CLOSE: "false",
      },
      error_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-web-error.log") : "/home/deploy/.pm2/logs/zakrom-web-error.log",
      out_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-web-out.log") : "/home/deploy/.pm2/logs/zakrom-web-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },

    // ─────────────────────────────────────────
    // 2. BullMQ Worker (search + enrichment + export)
    // ─────────────────────────────────────────
    {
      name: "zakrom-worker",
      script: "node_modules/.bin/tsx",
      args: "scripts/start-worker.ts",
      cwd: APP_DIR,
      instances: 2,
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        DATABASE_RUNTIME_ROLE: "worker",
        DATABASE_URL_WORKER: process.env.DATABASE_URL_WORKER || process.env.DATABASE_URL,
        DATABASE_URL: process.env.DATABASE_URL_WORKER || process.env.DATABASE_URL,
        DATABASE_ROLE_SEPARATION_ENFORCED: "false",
        SCRAPER_PROVIDER: "python",
        PYTHON_SERVICE_URL: process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8000",
        NEXTAUTH_URL: process.env.NEXTAUTH_URL || PUBLIC_URL,
        APP_URL: process.env.APP_URL || process.env.NEXTAUTH_URL || PUBLIC_URL,
        PUBLIC_URL,
        NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || process.env.NEXTAUTH_URL || PUBLIC_URL,
        NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || process.env.NEXTAUTH_URL || PUBLIC_URL,
        NEXT_PUBLIC_ENABLE_STRIPE_MOCK: process.env.NEXT_PUBLIC_ENABLE_STRIPE_MOCK || "false",
        SCRAPER_REQUEST_TIMEOUT_MS: 28000,
        ALLOW_EXPLORE_PAGINATION: "false",
        GOOGLE_PLACES_FIELD_PROFILE_DEFAULT: "lite",
        GOOGLE_PLACES_MAX_CONCURRENCY: 12,
        GOOGLE_PLACES_FETCH_TIMEOUT_MS: 9000,
        NEGATIVE_CACHE_ENABLED: "true",
        DEEP_PREFILL_ADAPTIVE_ENABLED: "true",
        DEEP_SEARCH_API_BUDGET_CAP: 36,
        DEEP_SEARCH_PREFILL_PAGES_CAP: 6,
        MAX_API_CALLS_PER_SEARCH: 48,
        PRISMA_QUERY_LOG: "false",
        SCRAPER_DOMAIN_MAX_CONCURRENCY: 2,
        SCRAPER_GLOBAL_MAX_CONCURRENCY: 60,
        ENRICHMENT_WORKER_CONCURRENCY: 8,
        ENRICHMENT_WORKER_MAX_CONCURRENCY: 16,
        INFLIGHT_LIMITER_WAIT_TIMEOUT_MS: 4000,
        INFLIGHT_LIMITER_POLL_MS: 50,
        WIDE_DISCOVERY_ENABLED: "true",
        WIDE_DISCOVERY_CANARY_PERCENT: 10,
        WIDE_DISCOVERY_ALLOWED_TIERS: "PRO,BUSINESS",
        WIDE_DISCOVERY_MAX_DISTRICTS: 8,
        WIDE_DISCOVERY_TARGET_UNIQUE: 250,
        WIDE_DISCOVERY_CREDIT_CAP_PRO: 72,
        WIDE_DISCOVERY_CREDIT_CAP_BUSINESS: 100,
        SECURITY_RLS_ENABLED: "true",
        SCRAPER_SSRF_GUARD_ENABLED: "true",
        SECURITY_RUNTIME_TAMPER_GUARD_ENABLED: "true",
        RUNTIME_TAMPER_API_CALLS_P95_THRESHOLD: 60,
        RUNTIME_TAMPER_DEEP_PREFILL_5M_THRESHOLD: 120,
        RUNTIME_TAMPER_RETRY_WASTE_THRESHOLD: 0.15,
        RUNTIME_TAMPER_FAIL_CLOSE: "false",
      },
      error_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-worker-error.log") : "/home/deploy/.pm2/logs/zakrom-worker-error.log",
      out_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-worker-out.log") : "/home/deploy/.pm2/logs/zakrom-worker-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },

    // ─────────────────────────────────────────
    // 3. Python Servis (Zakrom e-posta scraper + Maps tarayıcı, port 8000)
    // ─────────────────────────────────────────
    {
      name: "zakrom-python",
      script: PYTHON_BIN,
      args: PYTHON_ENTRY,
      cwd: path.join(APP_DIR, "python-service"),
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      env: {
        PYTHONUNBUFFERED: "1",
        PYTHON_BIND_HOST,
        PYTHON_PORT,
        OUTBOUND_PROXY_URL: process.env.OUTBOUND_PROXY_URL || "http://127.0.0.1:3128",
        PROXY_LIST: process.env.PROXY_LIST || "",
        PLAYWRIGHT_PROXY_ENABLED: process.env.PLAYWRIGHT_PROXY_ENABLED || "true",
        PLAYWRIGHT_PROXY_URL: process.env.PLAYWRIGHT_PROXY_URL || "",
        PLAYWRIGHT_PROXY_BYPASS: process.env.PLAYWRIGHT_PROXY_BYPASS || "127.0.0.1,localhost",
      },
      error_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-python-error.log") : "/home/deploy/.pm2/logs/zakrom-python-error.log",
      out_file: process.env.PM2_LOG_DIR ? path.join(process.env.PM2_LOG_DIR, "zakrom-python-out.log") : "/home/deploy/.pm2/logs/zakrom-python-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
    },
  ],
};
