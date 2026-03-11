-- Core tenant-isolation RLS policies.
-- NOTE: enforcement is controlled per-session with:
--   set_config('app.security_rls_enabled', 'true'|'false', true)
--   set_config('app.current_user_id', '<user-id>', true)

-- Lead
ALTER TABLE "Lead" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Lead" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lead_tenant_isolation_policy" ON "Lead";
CREATE POLICY "lead_tenant_isolation_policy"
ON "Lead"
FOR ALL
USING (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
)
WITH CHECK (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
);

-- SearchHistory
ALTER TABLE "SearchHistory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SearchHistory" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "search_history_tenant_isolation_policy" ON "SearchHistory";
CREATE POLICY "search_history_tenant_isolation_policy"
ON "SearchHistory"
FOR ALL
USING (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
)
WITH CHECK (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
);

-- SearchReport
ALTER TABLE "SearchReport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SearchReport" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "search_report_tenant_isolation_policy" ON "SearchReport";
CREATE POLICY "search_report_tenant_isolation_policy"
ON "SearchReport"
FOR ALL
USING (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
)
WITH CHECK (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
);

-- CreditTransaction
ALTER TABLE "CreditTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CreditTransaction" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "credit_transaction_tenant_isolation_policy" ON "CreditTransaction";
CREATE POLICY "credit_transaction_tenant_isolation_policy"
ON "CreditTransaction"
FOR ALL
USING (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
)
WITH CHECK (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR "userId" = current_setting('app.current_user_id', true)
);

-- AuditLog
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "audit_log_tenant_isolation_policy" ON "AuditLog";
CREATE POLICY "audit_log_tenant_isolation_policy"
ON "AuditLog"
FOR ALL
USING (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR (
    "userId" IS NOT NULL
    AND "userId" = current_setting('app.current_user_id', true)
  )
)
WITH CHECK (
  COALESCE(current_setting('app.security_rls_enabled', true), 'false') <> 'true'
  OR (
    "userId" IS NOT NULL
    AND "userId" = current_setting('app.current_user_id', true)
  )
);
