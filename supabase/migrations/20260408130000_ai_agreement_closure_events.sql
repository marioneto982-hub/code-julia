-- Rastreabilidade + idempotência do fechamento de acordo pela IA (antes da revisão humana).
-- Reversível: DROP TABLE public.ai_agreement_closure_events;

CREATE TABLE IF NOT EXISTS public.ai_agreement_closure_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants (id) ON DELETE CASCADE,
  case_id uuid NOT NULL REFERENCES public.collection_cases (id) ON DELETE CASCADE,
  debtor_id uuid NOT NULL REFERENCES public.debtors (id) ON DELETE CASCADE,
  agreement_id uuid REFERENCES public.signed_agreements (id) ON DELETE SET NULL,
  idempotency_key text NOT NULL,
  correlation_id text NOT NULL,
  source text NOT NULL DEFAULT 'ai-agent',
  event_type text NOT NULL DEFAULT 'agreement_review_requested',
  detected_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processing_phase text NOT NULL DEFAULT 'detected',
  generate_agreement_http_status integer,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_agreement_closure_events_idempotency_key_key UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_closure_tenant_case_detected
  ON public.ai_agreement_closure_events (tenant_id, case_id, detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_closure_correlation
  ON public.ai_agreement_closure_events (correlation_id);

COMMENT ON TABLE public.ai_agreement_closure_events IS
  'Evento persistido quando a IA detecta aceite válido para fila de revisão humana (signed_agreements). Idempotência via idempotency_key.';

COMMENT ON COLUMN public.ai_agreement_closure_events.processing_phase IS
  'detected | dispatch_sent | agreement_row_created | dispatch_failed | skipped_existing_agreement | deduplicated_event';

ALTER TABLE public.ai_agreement_closure_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_full_ai_agreement_closure_events"
  ON public.ai_agreement_closure_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
