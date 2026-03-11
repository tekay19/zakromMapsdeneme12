-- Phase-2 DB role separation bootstrap.
-- Run with a superuser/admin connection in PostgreSQL.
-- Adjust passwords and schema names before production use.

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_web_role') THEN
    CREATE ROLE app_web_role LOGIN PASSWORD 'CHANGE_ME_WEB_ROLE_PASSWORD';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_worker_role') THEN
    CREATE ROLE app_worker_role LOGIN PASSWORD 'CHANGE_ME_WORKER_ROLE_PASSWORD';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_public_read_role') THEN
    CREATE ROLE app_public_read_role LOGIN PASSWORD 'CHANGE_ME_PUBLIC_ROLE_PASSWORD';
  END IF;
END $$;

-- Web role: full DML on app tables.
GRANT CONNECT ON DATABASE postgres TO app_web_role;
GRANT USAGE ON SCHEMA public TO app_web_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_web_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_web_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_web_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_web_role;

-- Worker role: broad write set for queue/scrape flows, no schema ownership.
GRANT CONNECT ON DATABASE postgres TO app_worker_role;
GRANT USAGE ON SCHEMA public TO app_worker_role;
GRANT SELECT, INSERT, UPDATE ON TABLE
  "User", "Place", "Lead", "SearchHistory", "SearchReport", "SearchCache",
  "DeepQueryIndex", "CreditTransaction", "AuditLog", "ApiKey"
TO app_worker_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_worker_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE ON TABLES TO app_worker_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_worker_role;

-- Public API role (strict): read-only baseline.
GRANT CONNECT ON DATABASE postgres TO app_public_read_role;
GRANT USAGE ON SCHEMA public TO app_public_read_role;
GRANT SELECT ON TABLE
  "User", "ApiKey", "SearchCache", "Place", "SearchHistory", "SearchReport"
TO app_public_read_role;

COMMIT;

-- Notes:
-- 1) Keep PUBLIC_API_DB_ROLE_STRICT=false until write paths are moved to SECURITY DEFINER functions.
-- 2) Recommended env split:
--    DATABASE_URL_WEB=postgresql://app_web_role:...@host:5432/db
--    DATABASE_URL_WORKER=postgresql://app_worker_role:...@host:5432/db
--    DATABASE_URL_PUBLIC_API=postgresql://app_public_read_role:...@host:5432/db

