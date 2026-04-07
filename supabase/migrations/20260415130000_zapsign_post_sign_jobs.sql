-- P0-3: fila auditável + retry para side-effects pós-assinatura ZapSign (fora do webhook HTTP).

CREATE TABLE public.zapsign_post_sign_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  signed_agreement_id uuid NOT NULL REFERENCES public.signed_agreements(id) ON DELETE CASCADE,
  caso_id uuid REFERENCES public.collection_cases(id) ON DELETE SET NULL,
  doc_token text NOT NULL,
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
  CONSTRAINT uq_zapsign_post_sign_agreement UNIQUE (signed_agreement_id)
);

CREATE INDEX idx_zapsign_post_sign_jobs_retry
  ON public.zapsign_post_sign_jobs (status, next_retry_at, created_at)
  WHERE status IN ('pending', 'failed');

CREATE INDEX idx_zapsign_post_sign_jobs_tenant
  ON public.zapsign_post_sign_jobs (tenant_id, created_at DESC);

CREATE TRIGGER trg_zapsign_post_sign_jobs_updated_at
  BEFORE UPDATE ON public.zapsign_post_sign_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auto_updated_at();

ALTER TABLE public.zapsign_post_sign_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_zapsign_post_sign_jobs"
  ON public.zapsign_post_sign_jobs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT ALL ON TABLE public.zapsign_post_sign_jobs TO service_role;

-- Processador: a cada 2 min (mesma ordem de grandeza que deliver-outbound-webhook)
SELECT cron.unschedule('process-zapsign-post-sign');
SELECT cron.schedule(
  'process-zapsign-post-sign',
  '*/2 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/process-zapsign-post-sign',
    headers := public.cron_edge_headers(),
    body := '{}'::jsonb
  );
  $$
);
