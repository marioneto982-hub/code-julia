-- Fila auditável + retry para side-effects pós-webhook Asaas (payment-webhook → process-asaas-webhook-post).
-- Padrão alinhado a zapsign_post_sign_jobs.

CREATE TABLE public.asaas_webhook_post_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  asaas_payment_id uuid NOT NULL REFERENCES public.asaas_payments(id) ON DELETE CASCADE,
  gateway_payment_id text NOT NULL,
  webhook_event text NOT NULL,
  payload jsonb NOT NULL,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'failed', 'success', 'exhausted')),
  attempt_count integer NOT NULL DEFAULT 0,
  max_retries integer NOT NULL DEFAULT 8,
  next_retry_at timestamptz,
  last_error text,
  last_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_asaas_webhook_post_job UNIQUE (gateway_payment_id, webhook_event)
);

CREATE INDEX idx_asaas_webhook_post_jobs_retry
  ON public.asaas_webhook_post_jobs (status, next_retry_at, created_at)
  WHERE status IN ('pending', 'failed');

CREATE INDEX idx_asaas_webhook_post_jobs_tenant
  ON public.asaas_webhook_post_jobs (tenant_id, created_at DESC);

CREATE TRIGGER trg_asaas_webhook_post_jobs_updated_at
  BEFORE UPDATE ON public.asaas_webhook_post_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auto_updated_at();

ALTER TABLE public.asaas_webhook_post_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_asaas_webhook_post_jobs"
  ON public.asaas_webhook_post_jobs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.asaas_webhook_post_jobs TO service_role;

SELECT cron.unschedule('process-asaas-webhook-post');
SELECT cron.schedule(
  'process-asaas-webhook-post',
  '*/2 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/process-asaas-webhook-post',
    headers := public.cron_edge_headers(),
    body := '{}'::jsonb
  );
  $$
);
