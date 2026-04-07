
-- 2.1 Debtor Restrictions (Blacklist CPF/CNPJ)
CREATE TABLE IF NOT EXISTS public.debtor_restrictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cpf_cnpj TEXT NOT NULL,
  restriction_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  legal_reference TEXT,
  source TEXT NOT NULL,
  valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_until DATE,
  verified BOOLEAN NOT NULL DEFAULT false,
  verified_by UUID,
  verified_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_debtor_restrictions_cpf_active ON public.debtor_restrictions(cpf_cnpj, active);
CREATE INDEX idx_debtor_restrictions_company ON public.debtor_restrictions(company_id, active, restriction_type);
ALTER TABLE public.debtor_restrictions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read restrictions" ON public.debtor_restrictions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert restrictions" ON public.debtor_restrictions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update restrictions" ON public.debtor_restrictions FOR UPDATE TO authenticated USING (true);

CREATE TRIGGER trg_auto_updated_at_debtor_restrictions
  BEFORE UPDATE ON public.debtor_restrictions
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- 2.2 Debtor Channel Opt-outs
CREATE TABLE IF NOT EXISTS public.debtor_channel_optouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id UUID NOT NULL,
  channel TEXT NOT NULL,
  opted_out_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  opted_out_reason TEXT,
  opted_out_via TEXT NOT NULL,
  registered_by UUID,
  active BOOLEAN NOT NULL DEFAULT true,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  revocation_reason TEXT,
  revocation_approval_id UUID,
  case_id UUID,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_debtor_optout_active ON public.debtor_channel_optouts(debtor_id, channel) WHERE active = true;
CREATE INDEX idx_debtor_optout_debtor ON public.debtor_channel_optouts(debtor_id, active);
ALTER TABLE public.debtor_channel_optouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read optouts" ON public.debtor_channel_optouts FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert optouts" ON public.debtor_channel_optouts FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated users can update optouts" ON public.debtor_channel_optouts FOR UPDATE TO authenticated USING (true);

-- 2.3 Delivery Proofs
CREATE TABLE IF NOT EXISTS public.delivery_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  interaction_id UUID NOT NULL,
  document_id UUID,
  channel TEXT NOT NULL,
  delivery_status TEXT NOT NULL,
  delivery_timestamp TIMESTAMPTZ NOT NULL,
  provider_message_id TEXT,
  provider_delivery_receipt JSONB,
  read_timestamp TIMESTAMPTZ,
  recipient_identifier TEXT NOT NULL,
  proof_type TEXT NOT NULL,
  legal_validity TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_delivery_proofs_interaction ON public.delivery_proofs(interaction_id);
CREATE INDEX idx_delivery_proofs_company ON public.delivery_proofs(company_id);
ALTER TABLE public.delivery_proofs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read delivery proofs" ON public.delivery_proofs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can insert delivery proofs" ON public.delivery_proofs FOR INSERT TO authenticated WITH CHECK (true);

-- 2.5 Interest & Fee Config
CREATE TABLE IF NOT EXISTS public.interest_fee_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE,
  monthly_interest_rate DECIMAL(6,5) NOT NULL DEFAULT 0.01000,
  late_fee_percent DECIMAL(6,5) NOT NULL DEFAULT 0.02000,
  daily_interest_rate DECIMAL(8,7),
  interest_calculation_method TEXT NOT NULL DEFAULT 'simple',
  calculation_basis TEXT NOT NULL DEFAULT 'current_balance',
  max_total_charges_percent DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.interest_fee_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read fee config" ON public.interest_fee_config FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can manage fee config" ON public.interest_fee_config FOR ALL TO authenticated USING (true);

CREATE TRIGGER trg_auto_updated_at_interest_fee_config
  BEFORE UPDATE ON public.interest_fee_config
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- Auto-calculate daily_interest_rate from monthly
CREATE OR REPLACE FUNCTION public.fn_calc_daily_interest()
RETURNS TRIGGER AS $$
BEGIN
  NEW.daily_interest_rate := NEW.monthly_interest_rate / 30;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_calc_daily_interest
  BEFORE INSERT OR UPDATE ON public.interest_fee_config
  FOR EACH ROW EXECUTE FUNCTION public.fn_calc_daily_interest();

-- Add signature fields to generated_documents
ALTER TABLE public.generated_documents 
  ADD COLUMN IF NOT EXISTS signature_legal_strength TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS signature_provider TEXT,
  ADD COLUMN IF NOT EXISTS signature_certificate_serial TEXT,
  ADD COLUMN IF NOT EXISTS signature_certificate_authority TEXT,
  ADD COLUMN IF NOT EXISTS signature_legal_reference TEXT DEFAULT 'MP 2.200-2/2001',
  ADD COLUMN IF NOT EXISTS signature_signer_cpf TEXT;
