
-- Message queue table for ordered, deduplicated processing
CREATE TABLE public.message_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id) ON DELETE CASCADE,
  case_id UUID REFERENCES public.collection_cases(id) ON DELETE SET NULL,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  message_id TEXT,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  sender_phone TEXT,
  message_content TEXT,
  raw_payload JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'done', 'failed', 'skipped')),
  error_message TEXT,
  retry_count INT NOT NULL DEFAULT 0,
  max_retries INT NOT NULL DEFAULT 3,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for ordered pickup: pending messages per debtor
CREATE INDEX idx_message_queue_pending ON public.message_queue (debtor_id, status, created_at ASC)
  WHERE status = 'pending';

-- Index for cleanup
CREATE INDEX idx_message_queue_done ON public.message_queue (status, processed_at)
  WHERE status IN ('done', 'failed');

-- Prevent duplicate message_id per tenant
CREATE UNIQUE INDEX idx_message_queue_dedup ON public.message_queue (tenant_id, message_id)
  WHERE message_id IS NOT NULL;

-- Auto-update updated_at
CREATE TRIGGER trg_message_queue_updated_at
  BEFORE UPDATE ON public.message_queue
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- RLS
ALTER TABLE public.message_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "service_role_full_access" ON public.message_queue
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "authenticated_read_own_tenant" ON public.message_queue
  FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
