-- ═══════════════════════════════════════════════════════════
-- BUG-SEC-01 / BUG-INF-01: Mover service_role JWT dos crons para Vault
-- O JWT NUNCA deve ficar em migrations. O valor é inserido manualmente
-- via SQL Editor → Dashboard → SQL.
-- ═══════════════════════════════════════════════════════════

-- 1. Inserir placeholder no Vault. O valor real é definido via Dashboard.
--    Execute no SQL Editor ANTES de rodar esta migration:
--    INSERT INTO vault.secrets (name, secret, description)
--    VALUES ('service_role_key', '<SERVICE_ROLE_JWT>', 'Supabase service role JWT for cron → edge function calls');
--
--    Ou se já existir, atualize:
--    UPDATE vault.secrets SET secret = '<SERVICE_ROLE_JWT>' WHERE name = 'service_role_key';

-- 2. Função helper que monta o header de auth a partir do Vault
CREATE OR REPLACE FUNCTION public.cron_edge_headers()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || (
      SELECT decrypted_secret FROM vault.decrypted_secrets
      WHERE name = 'service_role_key' LIMIT 1
    )
  );
$$;

-- Apenas postgres/service_role pode chamar
REVOKE ALL ON FUNCTION public.cron_edge_headers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cron_edge_headers() TO postgres;
GRANT EXECUTE ON FUNCTION public.cron_edge_headers() TO service_role;

-- 3. Reescrever TODOS os cron jobs usando a função helper (incluindo process-message-queue)

SELECT cron.unschedule('process-message-queue');
SELECT cron.schedule('process-message-queue', '* * * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/process-message-queue',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('boleto-cron');
SELECT cron.schedule('boleto-cron', '0 11 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/boleto-cron',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('cron-health-monitor');
SELECT cron.schedule('cron-health-monitor', '*/15 * * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/cron-health-monitor',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('daily-ai-report');
SELECT cron.schedule('daily-ai-report', '0 21 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-ai-report',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('daily-productivity-snapshot');
SELECT cron.schedule('daily-productivity-snapshot', '0 2 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-productivity-snapshot',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('daily-usage-metrics');
SELECT cron.schedule('daily-usage-metrics', '0 3 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-usage-metrics',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('idempotency-cleanup');
SELECT cron.schedule('idempotency-cleanup', '0 */6 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/idempotency-cleanup',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('monthly-commission-report');
SELECT cron.schedule('monthly-commission-report', '0 9 1 * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/monthly-commission-report',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('overdue-handler');
SELECT cron.schedule('overdue-handler', '0 10 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/overdue-handler',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('payment-reminder');
SELECT cron.schedule('payment-reminder', '0 12 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/payment-reminder',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('promise-breach-check');
SELECT cron.schedule('promise-breach-check', '0 11 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/promise-breach-check',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('promise-reminder');
SELECT cron.schedule('promise-reminder', '30 11 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/promise-reminder',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('rate-limit-cleanup');
SELECT cron.schedule('rate-limit-cleanup', '0 */4 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/rate-limit-cleanup',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('removal-deadline-monitor');
SELECT cron.schedule('removal-deadline-monitor', '0 9 * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/removal-deadline-monitor',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);

SELECT cron.unschedule('sla-monitor');
SELECT cron.schedule('sla-monitor', '*/30 * * * *', $$
  SELECT net.http_post(
    url:='https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/sla-monitor',
    headers:=public.cron_edge_headers(),
    body:='{}'::jsonb
  );
$$);
