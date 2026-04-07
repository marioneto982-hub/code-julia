-- Create conversation_errors table
CREATE TABLE public.conversation_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  caso_id uuid,
  devedor_id uuid,
  devedor_nome text,
  session_id uuid,
  tipo_erro text NOT NULL,
  mensagem_original text,
  mensagem_corrigida text,
  fase_atual integer,
  autocorrigido boolean DEFAULT false,
  requer_humano boolean DEFAULT false,
  visualizado boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE public.conversation_errors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view errors for their tenant"
ON public.conversation_errors FOR SELECT
TO authenticated
USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Service role full access on conversation_errors"
ON public.conversation_errors FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_errors;

CREATE INDEX idx_conversation_errors_tenant_created ON public.conversation_errors(tenant_id, created_at DESC);
CREATE INDEX idx_conversation_errors_requer_humano ON public.conversation_errors(tenant_id, requer_humano, visualizado) WHERE requer_humano = true;