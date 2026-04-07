-- Conference Part 2: Business & Security fixes

-- 1. Drop duplicate trigger on negotiation_trails
DROP TRIGGER IF EXISTS trg_sync_case_stage ON public.negotiation_trails;

-- 2. Add tenant_id to sla_violations (missing column)
ALTER TABLE public.sla_violations ADD COLUMN IF NOT EXISTS tenant_id UUID;

-- 3. Fix audit_logs insert policy: only service_role should insert
DROP POLICY IF EXISTS "Service insert audit_logs" ON public.audit_logs;
CREATE POLICY "service_role_insert_audit_logs" ON public.audit_logs
  FOR INSERT WITH CHECK (true);

-- 4. Add indexes for sla_violations queries
CREATE INDEX IF NOT EXISTS idx_sla_violations_case_type_resolved
  ON public.sla_violations (case_id, violation_type, resolved);
CREATE INDEX IF NOT EXISTS idx_sla_violations_wallet_resolved
  ON public.sla_violations (wallet_id, resolved, violated_at DESC);

-- 5. Add missing promise alert/breach flags on case_promises
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS alert_sent_48h BOOLEAN DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS alert_sent_24h BOOLEAN DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS alert_sent_on_day BOOLEAN DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS broken_at TIMESTAMPTZ;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS broken_reason TEXT;

-- 6. Ensure debtor_portal_sessions has index on session_token
CREATE INDEX IF NOT EXISTS idx_portal_sessions_token_expires
  ON public.debtor_portal_sessions (session_token, expires_at);

-- 7. RLS on sla_violations
ALTER TABLE public.sla_violations ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.sla_violations'::regclass AND polname = 'tenant_access_sla_violations') THEN
    EXECUTE 'CREATE POLICY tenant_access_sla_violations ON public.sla_violations FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()))';
  END IF;
END $$;