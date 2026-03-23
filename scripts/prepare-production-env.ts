import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";

const rootDir = process.cwd();
const sourceEnvPath = path.join(rootDir, ".env");
const outputEnvPath = path.join(rootDir, "deploy", "env", ".env.production.ready");
const outputGoLivePath = path.join(rootDir, "deploy", "vps", ".env.go-live");

function readEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing env file: ${filePath}`);
  }

  return dotenv.parse(fs.readFileSync(filePath, "utf8"));
}

function randomHex(bytes: number) {
  return crypto.randomBytes(bytes).toString("hex");
}

function randomPassword(length: number) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@$%^*-_=+";
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function ensureUrl(rawValue: string | undefined, fallback: string) {
  const value = rawValue?.trim();
  return value && /^https?:\/\//i.test(value) ? value : fallback;
}

function prefer(rawValue: string | undefined, fallback: string) {
  const value = rawValue?.trim();
  return value && value.length > 0 ? value : fallback;
}

function quoteIfNeeded(value: string) {
  return /[\s#"'`]/.test(value) ? JSON.stringify(value) : value;
}

function buildConnectionString(password: string) {
  return `postgresql://zakrom:${encodeURIComponent(password)}@127.0.0.1:5432/zakrom`;
}

function writeEnvFile(filePath: string, entries: Array<[string, string]>) {
  const lines = entries.map(([key, value]) => `${key}=${quoteIfNeeded(value)}`);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function main() {
  const sourceEnv = readEnvFile(sourceEnvPath);

  const serverHost = prefer(process.env.PRODUCTION_SERVER_HOST, "89.167.7.159");
  const publicUrl = ensureUrl(process.env.PRODUCTION_PUBLIC_URL, `http://${serverHost}`);
  const siteUrl = ensureUrl(process.env.PRODUCTION_SITE_URL, publicUrl);
  const dbPassword = randomPassword(24);
  const authSecret = randomHex(32);
  const totpEncKey = randomHex(32);
  const databaseUrl = buildConnectionString(dbPassword);

  const productionEntries: Array<[string, string]> = [
    ["APP_DIR", "/opt/zakrom"],
    ["NODE_ENV", "production"],
    ["PUBLIC_URL", publicUrl],
    ["WEB_BIND_HOST", "0.0.0.0"],
    ["PORT", "3001"],
    ["PYTHON_BIND_HOST", "127.0.0.1"],
    ["PYTHON_PORT", "8000"],
    ["DATABASE_URL", databaseUrl],
    ["DATABASE_URL_WEB", databaseUrl],
    ["DATABASE_URL_WORKER", databaseUrl],
    ["DATABASE_URL_PUBLIC_API", databaseUrl],
    ["REDIS_URL", prefer(sourceEnv.REDIS_URL, "redis://127.0.0.1:6379")],
    ["NEXTAUTH_URL", publicUrl],
    ["AUTH_TRUST_HOST", "true"],
    ["APP_URL", publicUrl],
    ["NEXT_PUBLIC_APP_URL", publicUrl],
    ["NEXT_PUBLIC_SITE_URL", siteUrl],
    ["AUTH_SECRET", authSecret],
    ["TOTP_ENC_KEY", totpEncKey],
    ["PYTHON_SERVICE_URL", "http://127.0.0.1:8000"],
    ["SCRAPER_PROVIDER", "python"],
    ["OUTBOUND_PROXY_URL", ""],
    ["PROXY_LIST", ""],
    ["PLAYWRIGHT_PROXY_ENABLED", "false"],
    ["PLAYWRIGHT_PROXY_URL", ""],
    ["PLAYWRIGHT_PROXY_BYPASS", "127.0.0.1,localhost"],
    ["EXTRACT_HTTP_RESOLVER", "threaded"],
    ["EXTRACT_HTTP_FORCE_IPV4", "false"],
    ["EXTRACT_MAX_CONCURRENT_REQUESTS", "24"],
    ["EXTRACT_PER_HOST_MAX_CONCURRENT_REQUESTS", "3"],
    ["EXTRACT_QUEUE_WAIT_TIMEOUT_MS", "4000"],
    ["EXTRACT_LOCAL_RESULT_CACHE_TTL_SEC", "300"],
    ["CRAWL_STAGE2_ENABLED", "true"],
    ["CRAWL_STAGE2_TIMEOUT_SECONDS", "20"],
    ["CRAWL_STAGE2_MAX_CONCURRENCY", "2"],
    ["CRAWL_STAGE2_SKIP_CONFIDENCE", "55"],
    ["CRAWL_STAGE2_RENDER_WAIT_MS", "1200"],
    ["CRAWL_OCR_ENABLED", "true"],
    ["CRAWL_OCR_MAX_PAGES", "2"],
    ["CRAWL_OCR_RENDER_WAIT_MS", "1200"],
    ["CRAWL_OCR_LANG", "eng"],
    ["TESSERACT_CMD", ""],
    ["GOOGLE_PLACES_API_KEY", prefer(sourceEnv.GOOGLE_PLACES_API_KEY, "")],
    ["NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", prefer(sourceEnv.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, "")],
    ["SMTP_USER", prefer(sourceEnv.SMTP_USER, "")],
    ["SMTP_PASS", prefer(sourceEnv.SMTP_PASS, "")],
    ["SMTP_FROM", prefer(sourceEnv.SMTP_FROM, "no-reply@zakrom.pro")],
    ["REQUIRE_EMAIL_VERIFICATION", "true"],
    ["REQUIRE_2FA", "true"],
    ["NEXT_PUBLIC_ENABLE_STRIPE_MOCK", prefer(sourceEnv.NEXT_PUBLIC_ENABLE_STRIPE_MOCK, "true")],
    ["SECURITY_ANTIBOT_ENABLED", "true"],
    ["SECURITY_ANTIBOT_PROXYCHECK_KEY", "CHANGE_ME_PROXYCHECK_KEY"],
    ["SECURITY_ANTIBOT_ALLOWLIST_IPS", "127.0.0.1,::1,YOUR_OFFICE_IP"],
    ["SECURITY_ANTIBOT_CACHE_TTL_SEC", "21600"],
    ["SECURITY_ANTIBOT_TIMEOUT_MS", "1200"],
    ["SECURITY_ANTIBOT_TRUST_CDN_HEADERS", "false"],
    ["SECURITY_ANTIBOT_TRUST_X_FORWARDED_FOR", "false"],
    ["SECURITY_ANTIBOT_EXCLUDED_PATH_PREFIXES", "/api/webhooks,/api/security/csp-report,/api/v1,/api/jobs,/api/exports,/api/visual-exports"],
    ["SECURITY_ANTIBOT_PROTECTED_API_PREFIXES", "/api/auth,/api/account,/api/dashboard,/api/admin"],
    ["SUPER_ADMIN_EMAILS", prefer(sourceEnv.SUPER_ADMIN_EMAILS, "")],
  ];

  const goLiveEntries: Array<[string, string]> = [
    ["DEPLOY_HOST", serverHost],
    ["PUBLIC_URL", publicUrl],
    ["ENV_FILE", "/etc/zakrom/production.env"],
    ["REPO_ARCHIVE", "/tmp/zakrom-release.tar.gz"],
    ["DB_PASSWORD", dbPassword],
  ];

  writeEnvFile(outputEnvPath, productionEntries);
  writeEnvFile(outputGoLivePath, goLiveEntries);

  console.log(`Wrote ${outputEnvPath}`);
  console.log(`Wrote ${outputGoLivePath}`);
  console.log("Review before deploy:");
  console.log("- SECURITY_ANTIBOT_PROXYCHECK_KEY");
  console.log("- SECURITY_ANTIBOT_ALLOWLIST_IPS");
  console.log("- NEXT_PUBLIC_SITE_URL if landing/marketing runs on Vercel or another domain");
  console.log("- NEXTAUTH_URL / APP_URL if domain or HTTPS changed");
  console.log("- GOOGLE / SMTP credentials if production restrictions differ");
}

main();
