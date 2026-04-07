-- ═══════════════════════════════════════════════════════════════
-- BUG-INF-02: Register 14 missing cron jobs via pg_cron + pg_net
-- All jobs call Supabase Edge Functions via HTTP POST
-- ═══════════════════════════════════════════════════════════════

-- Enable pg_cron and pg_net extensions (idempotent)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Grant cron usage to postgres role
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- ─── Helper: build Edge Function URL ───
-- Uses the project ref to construct the URL
-- Project: fpbpsemgbynkwzbcpixa

-- ═══════════════════════════════════════════════════════════════
-- 1. boleto-cron — Every 30 min (update overdue days, detect overdue boletos)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'boleto-cron',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/boleto-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 2. promise-breach-check — Every 2 hours (D-2, D-1, D-day alerts)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'promise-breach-check',
  '0 */2 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/promise-breach-check',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 3. promise-reminder — Daily at 09:00 BRT (UTC-3 = 12:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'promise-reminder',
  '0 12 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/promise-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 4. payment-reminder — Daily at 10:00 BRT (13:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'payment-reminder',
  '0 13 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/payment-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 5. overdue-handler — Daily at 08:00 BRT (11:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'overdue-handler',
  '0 11 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/overdue-handler',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 6. daily-ai-report — Daily at 23:00 BRT (02:00 UTC next day)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'daily-ai-report',
  '0 2 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-ai-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 7. daily-productivity-snapshot — Daily at 22:00 BRT (01:00 UTC next day)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'daily-productivity-snapshot',
  '0 1 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-productivity-snapshot',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 8. daily-usage-metrics — Daily at 23:30 BRT (02:30 UTC next day)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'daily-usage-metrics',
  '30 2 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-usage-metrics',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 9. idempotency-cleanup — Every 15 min (remove expired keys)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'idempotency-cleanup',
  '*/15 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/idempotency-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 10. rate-limit-cleanup — Every 10 min (remove expired buckets)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'rate-limit-cleanup',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/rate-limit-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 11. sla-monitor — Every hour (check SLA violations)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'sla-monitor',
  '15 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/sla-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 12. cron-health-monitor — Every 30 min (monitor cron health)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'cron-health-monitor',
  '5,35 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/cron-health-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 13. removal-deadline-monitor — Daily at 07:00 BRT (10:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'removal-deadline-monitor',
  '0 10 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/removal-deadline-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 14. monthly-commission-report — 1st of month at 06:00 BRT (09:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'monthly-commission-report',
  '0 9 1 * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/monthly-commission-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- Ensure cron_job_health rows exist for all 14 jobs
-- ═══════════════════════════════════════════════════════════════
INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status) VALUES
  ('boleto-cron', 30, 'healthy'),
  ('promise-breach-check', 120, 'healthy'),
  ('promise-reminder', 1440, 'healthy'),
  ('payment-reminder', 1440, 'healthy'),
  ('overdue-handler', 1440, 'healthy'),
  ('daily-ai-report', 1440, 'healthy'),
  ('daily-productivity-snapshot', 1440, 'healthy'),
  ('daily-usage-metrics', 1440, 'healthy'),
  ('idempotency-cleanup', 15, 'healthy'),
  ('rate-limit-cleanup', 10, 'healthy'),
  ('sla-monitor', 60, 'healthy'),
  ('cron-health-monitor', 30, 'healthy'),
  ('removal-deadline-monitor', 1440, 'healthy'),
  ('monthly-commission-report', 43200, 'healthy')
ON CONFLICT (job_name) DO UPDATE SET
  expected_interval_minutes = EXCLUDED.expected_interval_minutes,
  updated_at = now();
