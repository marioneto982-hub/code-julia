-- Align cron_job_health with the 14 cron jobs expected in Fase 1.
-- Idempotent: only upserts the health rows and refreshes expected intervals.

INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status)
VALUES
  ('boleto-cron', 30, 'unknown'),
  ('promise-breach-check', 120, 'unknown'),
  ('promise-reminder', 1440, 'unknown'),
  ('payment-reminder', 1440, 'unknown'),
  ('overdue-handler', 1440, 'unknown'),
  ('daily-ai-report', 1440, 'unknown'),
  ('daily-productivity-snapshot', 1440, 'unknown'),
  ('daily-usage-metrics', 1440, 'unknown'),
  ('idempotency-cleanup', 15, 'unknown'),
  ('rate-limit-cleanup', 10, 'unknown'),
  ('sla-monitor', 60, 'unknown'),
  ('cron-health-monitor', 30, 'unknown'),
  ('removal-deadline-monitor', 1440, 'unknown'),
  ('monthly-commission-report', 43200, 'unknown')
ON CONFLICT (job_name) DO UPDATE SET
  expected_interval_minutes = EXCLUDED.expected_interval_minutes,
  updated_at = now();
