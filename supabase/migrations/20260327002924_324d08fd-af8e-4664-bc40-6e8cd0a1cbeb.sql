
-- Enums for audit module
DO $$ BEGIN
  CREATE TYPE public.audit_criticality AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.audit_actor_type AS ENUM ('human', 'ai', 'system');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.audit_source AS ENUM ('web_app', 'mobile_app', 'api', 'edge_function', 'cron_job', 'webhook', 'import_pipeline');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enhance audit_logs table with new columns
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS log_number TEXT,
  ADD COLUMN IF NOT EXISTS event_category TEXT,
  ADD COLUMN IF NOT EXISTS event_label TEXT,
  ADD COLUMN IF NOT EXISTS criticality TEXT DEFAULT 'low',
  ADD COLUMN IF NOT EXISTS actor_name TEXT DEFAULT 'Sistema',
  ADD COLUMN IF NOT EXISTS actor_type TEXT DEFAULT 'human',
  ADD COLUMN IF NOT EXISTS actor_profile TEXT,
  ADD COLUMN IF NOT EXISTS case_id UUID,
  ADD COLUMN IF NOT EXISTS case_number TEXT,
  ADD COLUMN IF NOT EXISTS debtor_id UUID,
  ADD COLUMN IF NOT EXISTS debtor_name TEXT,
  ADD COLUMN IF NOT EXISTS wallet_id UUID,
  ADD COLUMN IF NOT EXISTS wallet_name TEXT,
  ADD COLUMN IF NOT EXISTS target_entity_type TEXT,
  ADD COLUMN IF NOT EXISTS target_entity_id UUID,
  ADD COLUMN IF NOT EXISTS target_entity_label TEXT,
  ADD COLUMN IF NOT EXISTS action_description TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS context JSONB,
  ADD COLUMN IF NOT EXISTS before_state JSONB,
  ADD COLUMN IF NOT EXISTS after_state JSONB,
  ADD COLUMN IF NOT EXISTS diff JSONB,
  ADD COLUMN IF NOT EXISTS approval_id UUID,
  ADD COLUMN IF NOT EXISTS session_id TEXT,
  ADD COLUMN IF NOT EXISTS request_id TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'web_app',
  ADD COLUMN IF NOT EXISTS occurred_at TIMESTAMPTZ DEFAULT now();

-- Rename existing columns for compatibility
-- entity_type -> event_type mapping: we keep entity_type as-is for existing data
-- action -> keep as-is, map to event_type in new code

-- Generate log number function
CREATE OR REPLACE FUNCTION public.generate_log_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM audit_logs WHERE tenant_id = p_tenant_id;
  RETURN 'LOG-' || v_year || '-' || lpad(v_count::text, 7, '0');
END;
$$;

-- Indexes for audit queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_occurred ON public.audit_logs(tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_case_id ON public.audit_logs(case_id, occurred_at DESC) WHERE case_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id, occurred_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_criticality ON public.audit_logs(criticality, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_category_type ON public.audit_logs(event_category, entity_type);

-- Full text search index
CREATE INDEX IF NOT EXISTS idx_audit_logs_fts ON public.audit_logs
  USING gin(to_tsvector('portuguese', coalesce(action_description, '') || ' ' || coalesce(actor_name, '') || ' ' || coalesce(debtor_name, '') || ' ' || coalesce(case_number, '')));

-- INSERT policy for service role (edge functions)
DO $$ BEGIN
  CREATE POLICY "Service insert audit_logs" ON public.audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
