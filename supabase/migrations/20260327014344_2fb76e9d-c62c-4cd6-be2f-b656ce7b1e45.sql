
-- =============================================
-- Negativation & Protest Module - Tables
-- =============================================

-- Negativation config per tenant
CREATE TABLE IF NOT EXISTS public.negativation_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'mock',
  auto_negativate_after_days INTEGER NOT NULL DEFAULT 60,
  prior_notification_days INTEGER NOT NULL DEFAULT 10,
  requires_approval BOOLEAN NOT NULL DEFAULT true,
  approval_min_role TEXT NOT NULL DEFAULT 'billing_manager',
  auto_remove_after_payment BOOLEAN NOT NULL DEFAULT true,
  removal_deadline_business_days INTEGER NOT NULL DEFAULT 5,
  min_debt_value_for_negativation DECIMAL(15,2) NOT NULL DEFAULT 100.00,
  notification_channel TEXT NOT NULL DEFAULT 'email',
  active BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id)
);

-- Protest config per tenant
CREATE TABLE IF NOT EXISTS public.protest_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'mock',
  auto_protest_after_days INTEGER NOT NULL DEFAULT 90,
  requires_approval BOOLEAN NOT NULL DEFAULT true,
  approval_min_role TEXT NOT NULL DEFAULT 'billing_manager',
  auto_cancel_after_payment BOOLEAN NOT NULL DEFAULT true,
  min_debt_value_for_protest DECIMAL(15,2) NOT NULL DEFAULT 500.00,
  active BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id)
);

-- Negativation records
CREATE TABLE IF NOT EXISTS public.negativation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  negativation_number TEXT NOT NULL UNIQUE,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id),
  debt_id UUID NOT NULL,
  wallet_id UUID,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  provider TEXT NOT NULL,
  debt_value DECIMAL(15,2) NOT NULL,
  debt_origin_date DATE NOT NULL,
  debt_due_date DATE NOT NULL,
  days_overdue INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_notification',
  prior_notification_sent_at TIMESTAMPTZ,
  prior_notification_channel TEXT,
  prior_notification_deadline DATE,
  approval_request_id UUID,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  provider_reference_id TEXT,
  provider_submission_payload JSONB,
  provider_response JSONB,
  activated_at TIMESTAMPTZ,
  payment_received_at TIMESTAMPTZ,
  removal_deadline DATE,
  removed_at TIMESTAMPTZ,
  removal_proof_path TEXT,
  anuencia_letter_path TEXT,
  expiration_date DATE,
  expiration_alert_sent BOOLEAN NOT NULL DEFAULT false,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  cancelled_by UUID,
  failed_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Protest records
CREATE TABLE IF NOT EXISTS public.protest_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  protest_number TEXT NOT NULL UNIQUE,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id),
  debt_id UUID NOT NULL,
  wallet_id UUID,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  provider TEXT NOT NULL,
  cartorio_name TEXT,
  cartorio_city TEXT,
  cartorio_state TEXT,
  debt_value DECIMAL(15,2) NOT NULL,
  debt_due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_approval',
  approval_request_id UUID,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  provider_reference_id TEXT,
  provider_submission_payload JSONB,
  provider_response JSONB,
  intimation_date DATE,
  payment_window_deadline DATE,
  activated_at TIMESTAMPTZ,
  cartorio_protocol TEXT,
  payment_received_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_costs DECIMAL(15,2),
  cancellation_reason TEXT,
  cancelled_by UUID,
  failed_at TIMESTAMPTZ,
  failure_reason TEXT,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Events log (immutable)
CREATE TABLE IF NOT EXISTS public.negativation_protest_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_type TEXT NOT NULL,
  reference_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  description TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  performed_by UUID,
  performer_type TEXT NOT NULL DEFAULT 'human',
  metadata JSONB,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =============================================
-- Indexes
-- =============================================
CREATE INDEX IF NOT EXISTS idx_negativation_records_case_status ON public.negativation_records(case_id, status);
CREATE INDEX IF NOT EXISTS idx_negativation_records_debtor_status ON public.negativation_records(debtor_id, status);
CREATE INDEX IF NOT EXISTS idx_negativation_records_tenant_status ON public.negativation_records(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_negativation_records_provider_ref ON public.negativation_records(provider_reference_id);
CREATE INDEX IF NOT EXISTS idx_protest_records_case_status ON public.protest_records(case_id, status);
CREATE INDEX IF NOT EXISTS idx_protest_records_debtor_status ON public.protest_records(debtor_id, status);
CREATE INDEX IF NOT EXISTS idx_protest_records_tenant_status ON public.protest_records(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_neg_prot_events_ref ON public.negativation_protest_events(reference_type, reference_id, created_at DESC);

-- =============================================
-- Triggers: updated_at
-- =============================================
CREATE TRIGGER set_updated_at_negativation_configs BEFORE UPDATE ON public.negativation_configs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER set_updated_at_protest_configs BEFORE UPDATE ON public.protest_configs FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER set_updated_at_negativation_records BEFORE UPDATE ON public.negativation_records FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER set_updated_at_protest_records BEFORE UPDATE ON public.protest_records FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- =============================================
-- Number generators
-- =============================================
CREATE OR REPLACE FUNCTION public.generate_negativation_number(p_tenant_id UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_count INTEGER; v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM negativation_records WHERE tenant_id = p_tenant_id;
  RETURN 'NEG-' || v_year || '-' || lpad(v_count::text, 6, '0');
END; $$;

CREATE OR REPLACE FUNCTION public.generate_protest_number(p_tenant_id UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_count INTEGER; v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM protest_records WHERE tenant_id = p_tenant_id;
  RETURN 'PRO-' || v_year || '-' || lpad(v_count::text, 6, '0');
END; $$;

CREATE OR REPLACE FUNCTION public.fn_auto_negativation_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.negativation_number IS NULL OR NEW.negativation_number = '' THEN
    NEW.negativation_number := public.generate_negativation_number(NEW.tenant_id);
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.fn_auto_protest_number()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.protest_number IS NULL OR NEW.protest_number = '' THEN
    NEW.protest_number := public.generate_protest_number(NEW.tenant_id);
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER trg_auto_negativation_number BEFORE INSERT ON public.negativation_records FOR EACH ROW EXECUTE FUNCTION public.fn_auto_negativation_number();
CREATE TRIGGER trg_auto_protest_number BEFORE INSERT ON public.protest_records FOR EACH ROW EXECUTE FUNCTION public.fn_auto_protest_number();

-- =============================================
-- RLS
-- =============================================
ALTER TABLE public.negativation_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.protest_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.negativation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.protest_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.negativation_protest_events ENABLE ROW LEVEL SECURITY;

-- Configs: read by authenticated in same tenant
CREATE POLICY "neg_configs_select" ON public.negativation_configs FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "neg_configs_update" ON public.negativation_configs FOR UPDATE TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "neg_configs_insert" ON public.negativation_configs FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "prot_configs_select" ON public.protest_configs FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "prot_configs_update" ON public.protest_configs FOR UPDATE TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "prot_configs_insert" ON public.protest_configs FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Records: tenant isolation
CREATE POLICY "neg_records_select" ON public.negativation_records FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "neg_records_insert" ON public.negativation_records FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "neg_records_update" ON public.negativation_records FOR UPDATE TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "prot_records_select" ON public.protest_records FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "prot_records_insert" ON public.protest_records FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "prot_records_update" ON public.protest_records FOR UPDATE TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Events: immutable - select only for authenticated, insert for service_role
CREATE POLICY "neg_prot_events_select" ON public.negativation_protest_events FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "neg_prot_events_insert" ON public.negativation_protest_events FOR INSERT TO service_role
  WITH CHECK (true);
CREATE POLICY "neg_prot_events_deny_update" ON public.negativation_protest_events FOR UPDATE USING (false);
CREATE POLICY "neg_prot_events_deny_delete" ON public.negativation_protest_events FOR DELETE USING (false);

-- Also allow authenticated insert for events (edge functions use service client but let's be safe)
CREATE POLICY "neg_prot_events_insert_auth" ON public.negativation_protest_events FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- =============================================
-- Cron job health entries
-- =============================================
INSERT INTO public.cron_job_health (job_name, status, expected_interval_minutes, updated_at)
VALUES
  ('negativation-status-poller', 'unknown', 240, now()),
  ('protest-status-poller', 'unknown', 120, now()),
  ('removal-deadline-monitor', 'unknown', 1440, now()),
  ('expiration-alert-monitor', 'unknown', 1440, now())
ON CONFLICT (job_name) DO NOTHING;
