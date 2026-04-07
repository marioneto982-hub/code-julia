
-- Enable realtime for notifications (if not already)
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. notification_preferences
CREATE TABLE public.notification_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE,
  preferences JSONB NOT NULL DEFAULT '{}',
  email_digest_enabled BOOLEAN NOT NULL DEFAULT false,
  email_digest_time TIME NOT NULL DEFAULT '08:00',
  sound_enabled BOOLEAN NOT NULL DEFAULT true,
  browser_notifications_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own prefs" ON public.notification_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER trg_notification_prefs_updated_at BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- 3. sla_configs
CREATE TABLE public.sla_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL UNIQUE,
  first_contact_hours INTEGER NOT NULL DEFAULT 48,
  min_weekly_attempts INTEGER NOT NULL DEFAULT 3,
  max_days_without_contact INTEGER NOT NULL DEFAULT 7,
  promise_follow_up_hours INTEGER NOT NULL DEFAULT 24,
  agreement_confirmation_hours INTEGER NOT NULL DEFAULT 4,
  handoff_response_hours INTEGER NOT NULL DEFAULT 2,
  sla_owner_id UUID,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.sla_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read sla_configs" ON public.sla_configs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin manage sla_configs" ON public.sla_configs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE TRIGGER trg_sla_configs_updated_at BEFORE UPDATE ON public.sla_configs
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- 4. sla_violations
CREATE TABLE public.sla_violations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  wallet_id UUID NOT NULL,
  sla_config_id UUID NOT NULL REFERENCES public.sla_configs(id),
  violation_type TEXT NOT NULL,
  expected_by TIMESTAMPTZ NOT NULL,
  violated_at TIMESTAMPTZ NOT NULL,
  hours_overdue DECIMAL(8,2),
  resolved BOOLEAN NOT NULL DEFAULT false,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  notified_supervisor BOOLEAN NOT NULL DEFAULT false,
  notified_manager BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sla_violations_wallet ON public.sla_violations(wallet_id, resolved, violated_at DESC);
CREATE INDEX idx_sla_violations_case ON public.sla_violations(case_id, violation_type, resolved);
ALTER TABLE public.sla_violations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read sla_violations" ON public.sla_violations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service insert sla_violations" ON public.sla_violations FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Service update sla_violations" ON public.sla_violations FOR UPDATE TO authenticated USING (true);

-- 5. productivity_goals
CREATE TABLE public.productivity_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_type TEXT NOT NULL,
  target_value DECIMAL(15,2) NOT NULL,
  period TEXT NOT NULL,
  applies_to TEXT NOT NULL,
  target_id UUID,
  valid_from DATE NOT NULL,
  valid_until DATE,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.productivity_goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read goals" ON public.productivity_goals FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin manage goals" ON public.productivity_goals FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'));

-- 6. productivity_snapshots
CREATE TABLE public.productivity_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_date DATE NOT NULL,
  operator_id UUID,
  wallet_id UUID,
  company_id UUID NOT NULL,
  contacts_made INTEGER NOT NULL DEFAULT 0,
  proposals_sent INTEGER NOT NULL DEFAULT 0,
  agreements_closed INTEGER NOT NULL DEFAULT 0,
  promises_registered INTEGER NOT NULL DEFAULT 0,
  value_recovered DECIMAL(15,2) NOT NULL DEFAULT 0,
  cases_processed INTEGER NOT NULL DEFAULT 0,
  sla_compliance_rate DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(snapshot_date, operator_id, wallet_id, company_id)
);
ALTER TABLE public.productivity_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read snapshots" ON public.productivity_snapshots FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service insert snapshots" ON public.productivity_snapshots FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Service update snapshots" ON public.productivity_snapshots FOR UPDATE TO authenticated USING (true);

-- 7. bank_reconciliation_batches
CREATE TABLE public.bank_reconciliation_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  bank_file_name TEXT NOT NULL,
  bank_file_type TEXT NOT NULL,
  total_records INTEGER NOT NULL,
  total_value DECIMAL(15,2) NOT NULL,
  matched_count INTEGER NOT NULL DEFAULT 0,
  unmatched_count INTEGER NOT NULL DEFAULT 0,
  divergent_count INTEGER NOT NULL DEFAULT 0,
  auto_confirmed_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'processing',
  processed_by UUID NOT NULL,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.bank_reconciliation_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read batches" ON public.bank_reconciliation_batches FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated insert batches" ON public.bank_reconciliation_batches FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated update batches" ON public.bank_reconciliation_batches FOR UPDATE TO authenticated USING (true);

-- 8. bank_reconciliation_items
CREATE TABLE public.bank_reconciliation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.bank_reconciliation_batches(id),
  bank_reference TEXT NOT NULL,
  bank_paid_value DECIMAL(15,2) NOT NULL,
  bank_paid_date DATE NOT NULL,
  bank_raw_data JSONB NOT NULL,
  boleto_id UUID,
  match_status TEXT NOT NULL,
  system_expected_value DECIMAL(15,2),
  value_difference DECIMAL(15,2),
  resolution TEXT,
  resolved_by UUID,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.bank_reconciliation_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read items" ON public.bank_reconciliation_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated insert items" ON public.bank_reconciliation_items FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Authenticated update items" ON public.bank_reconciliation_items FOR UPDATE TO authenticated USING (true);

-- 9. debtor_portal_sessions
CREATE TABLE public.debtor_portal_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id UUID NOT NULL,
  session_token TEXT NOT NULL UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  pages_accessed TEXT[] NOT NULL DEFAULT '{}',
  actions_taken TEXT[] NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_portal_sessions_token ON public.debtor_portal_sessions(session_token, expires_at);
ALTER TABLE public.debtor_portal_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service manage portal sessions" ON public.debtor_portal_sessions FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 10. commission_configs
CREATE TABLE public.commission_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL UNIQUE,
  creditor_name TEXT NOT NULL,
  creditor_cnpj TEXT NOT NULL,
  creditor_email TEXT NOT NULL,
  commission_type TEXT NOT NULL,
  base_commission_percent DECIMAL(5,2),
  tiers JSONB,
  fixed_value_per_case DECIMAL(15,2),
  commission_basis TEXT NOT NULL DEFAULT 'recovered_value',
  payment_frequency TEXT NOT NULL DEFAULT 'monthly',
  next_payment_date DATE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.commission_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read commission_configs" ON public.commission_configs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin manage commission_configs" ON public.commission_configs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE TRIGGER trg_commission_configs_updated_at BEFORE UPDATE ON public.commission_configs
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- 11. commission_calculations
CREATE TABLE public.commission_calculations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL,
  wallet_id UUID NOT NULL,
  config_id UUID NOT NULL REFERENCES public.commission_configs(id),
  recovered_event_type TEXT NOT NULL,
  recovered_event_id UUID NOT NULL,
  recovered_value DECIMAL(15,2) NOT NULL,
  commission_percent DECIMAL(5,2) NOT NULL,
  commission_value DECIMAL(15,2) NOT NULL,
  creditor_repasse DECIMAL(15,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_report_id UUID,
  calculated_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.commission_calculations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read calculations" ON public.commission_calculations FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service insert calculations" ON public.commission_calculations FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Service update calculations" ON public.commission_calculations FOR UPDATE TO authenticated USING (true);

-- 12. commission_reports
CREATE TABLE public.commission_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_recovered DECIMAL(15,2) NOT NULL,
  total_commission DECIMAL(15,2) NOT NULL,
  total_repasse DECIMAL(15,2) NOT NULL,
  cases_count INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  report_file_path TEXT,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.commission_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read reports" ON public.commission_reports FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admin manage reports" ON public.commission_reports FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'super_admin'));
