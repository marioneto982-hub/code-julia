-- Add tenant_ai_config table to store encrypted AI provider credentials
CREATE TABLE IF NOT EXISTS public.tenant_ai_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  provider TEXT NOT NULL DEFAULT 'anthropic',
  api_key_encrypted TEXT,
  model TEXT NOT NULL DEFAULT 'claude-sonnet-4-20250514',
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_tenant_ai_config_tenant ON public.tenant_ai_config(tenant_id, provider, ativo);

ALTER TABLE public.tenant_ai_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can manage tenant_ai_config"
  ON public.tenant_ai_config FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

CREATE TRIGGER trg_tenant_ai_config_updated_at
  BEFORE UPDATE ON public.tenant_ai_config
  FOR EACH ROW EXECUTE FUNCTION fn_auto_updated_at();
