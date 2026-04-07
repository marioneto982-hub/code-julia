
-- 1. tenant_payment_config
CREATE TABLE public.tenant_payment_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  gateway TEXT NOT NULL DEFAULT 'asaas',
  api_key_encrypted TEXT,
  webhook_secret TEXT,
  ambiente TEXT NOT NULL DEFAULT 'sandbox' CHECK (ambiente IN ('sandbox', 'producao')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ DEFAULT now(),
  UNIQUE(tenant_id, gateway)
);
ALTER TABLE public.tenant_payment_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_payment_config_tenant" ON public.tenant_payment_config
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- 2. tenant_zapsign_config
CREATE TABLE public.tenant_zapsign_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) UNIQUE,
  token_encrypted TEXT,
  email_empresa TEXT,
  nome_empresa TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.tenant_zapsign_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_zapsign_config_tenant" ON public.tenant_zapsign_config
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- 3. asaas_payments
CREATE TABLE public.asaas_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  caso_id UUID NOT NULL REFERENCES public.collection_cases(id),
  acordo_id UUID,
  devedor_id UUID NOT NULL REFERENCES public.debtors(id),
  gateway TEXT NOT NULL DEFAULT 'asaas',
  gateway_payment_id TEXT,
  gateway_customer_id TEXT,
  valor DECIMAL NOT NULL,
  vencimento DATE NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'avista',
  numero_parcela INTEGER,
  total_parcelas INTEGER,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
  pix_qr_code_url TEXT,
  pix_copia_cola TEXT,
  link_pagamento TEXT,
  reminder_count INTEGER NOT NULL DEFAULT 0,
  pago_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.asaas_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "asaas_payments_tenant" ON public.asaas_payments
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE INDEX idx_asaas_payments_caso ON public.asaas_payments(caso_id);
CREATE INDEX idx_asaas_payments_acordo ON public.asaas_payments(acordo_id);
CREATE INDEX idx_asaas_payments_status ON public.asaas_payments(status, vencimento);
CREATE INDEX idx_asaas_payments_gateway ON public.asaas_payments(gateway_payment_id);

-- 4. asaas_payment_installments
CREATE TABLE public.asaas_payment_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  payment_id UUID NOT NULL REFERENCES public.asaas_payments(id),
  acordo_id UUID,
  numero_parcela INTEGER NOT NULL,
  valor DECIMAL NOT NULL,
  vencimento DATE NOT NULL,
  gateway_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'vencido', 'cancelado')),
  pago_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.asaas_payment_installments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "asaas_payment_installments_tenant" ON public.asaas_payment_installments
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- 5. signed_agreements
CREATE TABLE public.signed_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  caso_id UUID NOT NULL REFERENCES public.collection_cases(id),
  devedor_id UUID NOT NULL REFERENCES public.debtors(id),
  template_id UUID REFERENCES public.document_templates(id),
  dados_preenchidos JSONB DEFAULT '{}',
  conteudo_gerado_html TEXT,
  conteudo_pdf_url TEXT,
  conteudo_pdf_assinado_url TEXT,
  status TEXT NOT NULL DEFAULT 'gerando' CHECK (status IN ('gerando','aguardando_revisao','aprovado','enviado_assinatura','assinado','recusado','cancelado')),
  motivo_rejeicao TEXT,
  revisado_por UUID,
  revisado_em TIMESTAMPTZ,
  visto_pelo_gestor BOOLEAN NOT NULL DEFAULT false,
  zapsign_doc_token TEXT,
  zapsign_link_devedor TEXT,
  zapsign_link_empresa TEXT,
  reminder_count INTEGER NOT NULL DEFAULT 0,
  enviado_em TIMESTAMPTZ,
  assinado_em TIMESTAMPTZ,
  cancelado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.signed_agreements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signed_agreements_tenant" ON public.signed_agreements
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE INDEX idx_signed_agreements_caso ON public.signed_agreements(caso_id);
CREATE INDEX idx_signed_agreements_status ON public.signed_agreements(status);

-- Encrypt/decrypt using extensions schema
CREATE OR REPLACE FUNCTION public.decrypt_api_key(encrypted_key TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
  SELECT extensions.pgp_sym_decrypt(encrypted_key::bytea, current_setting('app.encryption_key', true))
$$;

CREATE OR REPLACE FUNCTION public.encrypt_api_key(plain_key TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
  SELECT extensions.pgp_sym_encrypt(plain_key, current_setting('app.encryption_key', true))::text
$$;

-- Storage buckets
INSERT INTO storage.buckets (id, name, public) VALUES ('qrcodes', 'qrcodes', true) ON CONFLICT DO NOTHING;
INSERT INTO storage.buckets (id, name, public) VALUES ('agreements-docs', 'agreements-docs', true) ON CONFLICT DO NOTHING;

-- Storage policies
CREATE POLICY "qrcodes_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'qrcodes');
CREATE POLICY "qrcodes_service_write" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'qrcodes');
CREATE POLICY "agreements_docs_public_read" ON storage.objects FOR SELECT USING (bucket_id = 'agreements-docs');
CREATE POLICY "agreements_docs_service_write" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'agreements-docs');

-- Update triggers
CREATE TRIGGER tr_asaas_payments_updated_at BEFORE UPDATE ON public.asaas_payments FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();
CREATE TRIGGER tr_signed_agreements_updated_at BEFORE UPDATE ON public.signed_agreements FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();
CREATE TRIGGER tr_tenant_payment_config_updated_at BEFORE UPDATE ON public.tenant_payment_config FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();
CREATE TRIGGER tr_tenant_zapsign_config_updated_at BEFORE UPDATE ON public.tenant_zapsign_config FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.signed_agreements;
ALTER PUBLICATION supabase_realtime ADD TABLE public.asaas_payments;
