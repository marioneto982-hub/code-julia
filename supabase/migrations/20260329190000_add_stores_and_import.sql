-- ═══════════════════════════════════════════════════════════════
-- Lojas (Stores) — importação por loja para redes de varejo
-- ═══════════════════════════════════════════════════════════════

-- ─── 1. Tabela stores ───
CREATE TABLE public.stores (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  fantasy_name  TEXT,
  cnpj          TEXT NOT NULL,
  city          TEXT,
  state         CHAR(2),
  phone         TEXT,
  responsible   TEXT,
  active        BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, cnpj)
);

ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "stores_tenant" ON public.stores
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "sr_stores" ON public.stores
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE INDEX idx_stores_tenant_id ON public.stores(tenant_id);
CREATE INDEX idx_stores_cnpj      ON public.stores(tenant_id, cnpj);

CREATE TRIGGER trg_stores_updated_at
  BEFORE UPDATE ON public.stores
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- ─── 2. store_id em collection_cases ───
ALTER TABLE public.collection_cases
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_collection_cases_store_id
  ON public.collection_cases(store_id);

-- ─── 3. store_id em debtors ───
ALTER TABLE public.debtors
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL;

-- ─── 4. Seed das 10 lojas da Rede A Econômica ───
-- tenant_id será preenchido via aplicação/seed separado;
-- aqui inserimos estrutura de exemplo comentada para referência.
-- Para inserir: UPDATE stores SET tenant_id = '<seu_tenant_id>' WHERE cnpj IN (...);

COMMENT ON TABLE public.stores IS
  'Lojas físicas da rede cedente. Vinculadas a casos e devedores para rastreio de origem.';
COMMENT ON COLUMN public.stores.cnpj IS
  'CNPJ da unidade (14 dígitos, sem máscara).';
COMMENT ON COLUMN public.stores.fantasy_name IS
  'Nome fantasia exibido nos textos da Julia (Fase 3).';
