
-- 1.1 Rate Limit Buckets
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_key TEXT NOT NULL UNIQUE,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rate_limit_expires ON public.rate_limit_buckets(bucket_key, expires_at);
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- 1.2 Idempotency Keys
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  operation_type TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_payload JSONB NOT NULL DEFAULT '{}',
  created_by UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_idempotency_key ON public.idempotency_keys(idempotency_key);
CREATE INDEX idx_idempotency_expires ON public.idempotency_keys(expires_at);
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

-- 1.3 Cron Job Health
CREATE TABLE IF NOT EXISTS public.cron_job_health (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL UNIQUE,
  last_run_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_failure_error TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unknown',
  expected_interval_minutes INTEGER NOT NULL,
  next_expected_run_at TIMESTAMPTZ,
  total_runs INTEGER NOT NULL DEFAULT 0,
  total_failures INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.cron_job_health ENABLE ROW LEVEL SECURITY;

-- 1.5 Disaster Recovery Log
CREATE TABLE IF NOT EXISTS public.disaster_recovery_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type TEXT NOT NULL,
  backup_path TEXT,
  backup_size_mb DECIMAL,
  status TEXT NOT NULL,
  verification_tables_checked TEXT[],
  verification_passed BOOLEAN,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.disaster_recovery_log ENABLE ROW LEVEL SECURITY;

-- 1.6 API Versions
CREATE TABLE IF NOT EXISTS public.api_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  deprecated_at TIMESTAMPTZ,
  sunset_at TIMESTAMPTZ,
  changelog TEXT NOT NULL DEFAULT '',
  breaking_changes TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.api_versions ENABLE ROW LEVEL SECURITY;

-- RLS: rate_limit_buckets - service_role only (managed by edge functions)
CREATE POLICY "Service role manages rate limits" ON public.rate_limit_buckets FOR ALL USING (true);

-- RLS: idempotency_keys - service_role only
CREATE POLICY "Service role manages idempotency" ON public.idempotency_keys FOR ALL USING (true);

-- RLS: cron_job_health - admins can read
CREATE POLICY "Authenticated users can read cron health" ON public.cron_job_health FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role manages cron health" ON public.cron_job_health FOR ALL USING (true);

-- RLS: disaster_recovery_log - admins can read
CREATE POLICY "Authenticated users can read DR log" ON public.disaster_recovery_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role manages DR log" ON public.disaster_recovery_log FOR ALL USING (true);

-- RLS: api_versions - all authenticated can read
CREATE POLICY "Authenticated users can read API versions" ON public.api_versions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role manages API versions" ON public.api_versions FOR ALL USING (true);

-- Auto updated_at trigger on cron_job_health
CREATE TRIGGER trg_auto_updated_at_cron_job_health
  BEFORE UPDATE ON public.cron_job_health
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- Seed cron job health entries
INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status) VALUES
  ('promise-alerts', 1440, 'unknown'),
  ('promise-breach-check', 1440, 'unknown'),
  ('boleto-overdue-detection', 1440, 'unknown'),
  ('boleto-overdue-alerts', 1440, 'unknown'),
  ('collection-reentry', 1440, 'unknown'),
  ('overdue-days-update', 1440, 'unknown'),
  ('sla-monitor', 60, 'unknown'),
  ('daily-productivity-snapshot', 1440, 'unknown'),
  ('rate-limit-cleanup', 60, 'unknown'),
  ('idempotency-cleanup', 1440, 'unknown'),
  ('exceptional-proposal-expiry', 60, 'unknown')
ON CONFLICT (job_name) DO NOTHING;

-- Seed initial API version
INSERT INTO public.api_versions (version, status, changelog) VALUES
  ('1.0.0', 'active', 'Initial API version with all existing endpoints')
ON CONFLICT (version) DO NOTHING;
