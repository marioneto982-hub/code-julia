
CREATE TABLE IF NOT EXISTS public.communication_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID REFERENCES public.collection_cases(id) ON DELETE SET NULL,
  debtor_id UUID REFERENCES public.debtors(id) ON DELETE SET NULL,
  tenant_id UUID REFERENCES public.tenants(id),
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  phone TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  message_id TEXT,
  error_message TEXT,
  sent_by UUID,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.communication_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view communication logs"
ON public.communication_logs FOR SELECT
TO authenticated
USING (
  tenant_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid())
);

CREATE POLICY "Authenticated users can insert communication logs"
ON public.communication_logs FOR INSERT
TO authenticated
WITH CHECK (
  tenant_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid())
);
