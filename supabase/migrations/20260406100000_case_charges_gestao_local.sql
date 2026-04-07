-- Etapa 1: gestão operacional de cobranças (somente persistência local; sem Asaas/generate-payment).

CREATE TABLE public.case_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id) ON DELETE CASCADE,
  debtor_id uuid NOT NULL REFERENCES public.debtors(id) ON DELETE RESTRICT,
  agreement_id uuid REFERENCES public.signed_agreements(id) ON DELETE SET NULL,
  installment_group_id uuid,
  charge_type text NOT NULL CHECK (charge_type IN ('entry', 'installment', 'single')),
  installment_number integer CHECK (installment_number IS NULL OR installment_number >= 1),
  description text NOT NULL DEFAULT '',
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'generated', 'pending', 'paid', 'overdue', 'cancelled', 'refunded')
  ),
  provider text,
  provider_charge_id text,
  invoice_url text,
  pix_payload text,
  pix_qr_code text,
  paid_at timestamptz,
  cancelled_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_case_charges_tenant_due ON public.case_charges (tenant_id, due_date);
CREATE INDEX idx_case_charges_tenant_status ON public.case_charges (tenant_id, status);
CREATE INDEX idx_case_charges_tenant_debtor ON public.case_charges (tenant_id, debtor_id);
CREATE INDEX idx_case_charges_tenant_case ON public.case_charges (tenant_id, case_id);
CREATE INDEX idx_case_charges_installment_group ON public.case_charges (tenant_id, installment_group_id)
  WHERE installment_group_id IS NOT NULL;

CREATE TRIGGER tr_case_charges_updated_at
  BEFORE UPDATE ON public.case_charges
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

ALTER TABLE public.case_charges ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access case_charges" ON public.case_charges
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

COMMENT ON TABLE public.case_charges IS
  'Cobranças planejadas/registradas na gestão operacional (MVP local). Integração Asaas etapa posterior.';
