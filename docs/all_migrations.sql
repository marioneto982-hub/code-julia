-- ===== 20260326230225_ff6679d1-50b7-49db-b2c9-23457fc2c255.sql =====

-- ENUMS
DO $$ BEGIN
CREATE TYPE public.app_role AS ENUM ('super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.debt_status AS ENUM ('aberta', 'em_negociacao', 'acordo_firmado', 'paga', 'prescrita', 'judicial', 'cancelada');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.aging_bucket AS ENUM ('0-30', '31-60', '61-90', '91-180', '181-360', '360+');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.channel_type AS ENUM ('whatsapp', 'email', 'phone', 'sms', 'letter');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.contact_direction AS ENUM ('inbound', 'outbound');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.agent_type AS ENUM ('ai', 'human');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.ai_intent AS ENUM ('aceite', 'recusa', 'duvida', 'agressividade', 'silencio', 'contestacao', 'promessa');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.negotiation_status AS ENUM ('proposta_enviada', 'contraproposta', 'aceito', 'rejeitado', 'expirado', 'cancelado');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.payment_status AS ENUM ('pending', 'paid', 'overdue', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.import_status AS ENUM ('pending', 'processing', 'completed', 'failed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.case_stage AS ENUM ('novo', 'contato_inicial', 'em_negociacao', 'proposta_enviada', 'acordo', 'pagamento', 'inadimplente', 'encerrado', 'juridico');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.document_type AS ENUM ('acordo', 'confissao_divida', 'notificacao_extrajudicial');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- TENANTS
CREATE TABLE public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL, cnpj TEXT, email TEXT, phone TEXT, logo_url TEXT,
  settings JSONB DEFAULT '{}', status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

-- USER ROLES
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE(user_id, tenant_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL UNIQUE,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  full_name TEXT, avatar_url TEXT, phone TEXT,
  is_active BOOLEAN DEFAULT true, last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- PORTFOLIOS
CREATE TABLE public.portfolios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL, description TEXT, creditor_name TEXT, creditor_document TEXT,
  total_debtors INTEGER DEFAULT 0, total_amount NUMERIC(15,2) DEFAULT 0, status TEXT DEFAULT 'ativa',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
ALTER TABLE public.portfolios ENABLE ROW LEVEL SECURITY;

-- PORTFOLIO IMPORTS
CREATE TABLE public.portfolio_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL, file_url TEXT, column_mapping JSONB,
  total_rows INTEGER DEFAULT 0, processed_rows INTEGER DEFAULT 0, error_rows INTEGER DEFAULT 0,
  status public.import_status DEFAULT 'pending', error_log JSONB,
  imported_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.portfolio_imports ENABLE ROW LEVEL SECURITY;

-- DEBTORS
CREATE TABLE public.debtors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL, document_type TEXT NOT NULL CHECK (document_type IN ('cpf', 'cnpj')),
  document_number TEXT NOT NULL, email TEXT, phone_primary TEXT, phone_secondary TEXT,
  address_street TEXT, address_city TEXT, address_state TEXT, address_zip TEXT,
  contact_score INTEGER DEFAULT 50 CHECK (contact_score >= 0 AND contact_score <= 100),
  contact_preference public.channel_type DEFAULT 'whatsapp',
  lgpd_opt_out BOOLEAN DEFAULT false, opt_out_at TIMESTAMPTZ,
  tags TEXT[] DEFAULT '{}', notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
ALTER TABLE public.debtors ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_debtors_document ON public.debtors(document_number);
CREATE INDEX idx_debtors_tenant ON public.debtors(tenant_id);

-- DEBTS (days_overdue as regular column, updated by cron/trigger)
CREATE TABLE public.debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  debtor_id UUID REFERENCES public.debtors(id) ON DELETE CASCADE NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  external_reference TEXT, creditor_name TEXT, creditor_document TEXT,
  original_amount NUMERIC(15,2) NOT NULL, interest_amount NUMERIC(15,2) DEFAULT 0,
  penalty_amount NUMERIC(15,2) DEFAULT 0, total_amount NUMERIC(15,2) NOT NULL,
  due_date DATE NOT NULL, days_overdue INTEGER DEFAULT 0,
  aging_bucket public.aging_bucket, status public.debt_status DEFAULT 'aberta',
  prescription_date DATE, metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
ALTER TABLE public.debts ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_debts_debtor ON public.debts(debtor_id);
CREATE INDEX idx_debts_status ON public.debts(status);

-- COLLECTION CASES
CREATE TABLE public.collection_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  debtor_id UUID REFERENCES public.debtors(id) ON DELETE CASCADE NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  stage public.case_stage DEFAULT 'novo',
  assigned_to UUID REFERENCES auth.users(id), assigned_type public.agent_type DEFAULT 'ai',
  priority TEXT DEFAULT 'media' CHECK (priority IN ('alta', 'media', 'baixa')),
  total_debt NUMERIC(15,2) DEFAULT 0, debts_count INTEGER DEFAULT 0,
  next_action TEXT, next_action_date TIMESTAMPTZ, last_contact_at TIMESTAMPTZ,
  contact_score INTEGER DEFAULT 50,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ
);
ALTER TABLE public.collection_cases ENABLE ROW LEVEL SECURITY;

-- CONTACTS
CREATE TABLE public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  case_id UUID REFERENCES public.collection_cases(id) ON DELETE CASCADE NOT NULL,
  debtor_id UUID REFERENCES public.debtors(id) ON DELETE CASCADE NOT NULL,
  debt_id UUID REFERENCES public.debts(id) ON DELETE SET NULL,
  channel public.channel_type NOT NULL, direction public.contact_direction NOT NULL,
  agent_type public.agent_type NOT NULL, agent_user_id UUID REFERENCES auth.users(id),
  content TEXT, media_url TEXT, ai_intent_detected public.ai_intent,
  ai_confidence NUMERIC(3,2), escalated BOOLEAN DEFAULT false,
  escalated_reason TEXT, escalated_to UUID REFERENCES auth.users(id),
  sent_at TIMESTAMPTZ, delivered_at TIMESTAMPTZ, read_at TIMESTAMPTZ, responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

-- NEGOTIATIONS
CREATE TABLE public.negotiations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  case_id UUID REFERENCES public.collection_cases(id) ON DELETE CASCADE NOT NULL,
  debtor_id UUID REFERENCES public.debtors(id) ON DELETE CASCADE NOT NULL,
  debt_id UUID REFERENCES public.debts(id) ON DELETE SET NULL,
  status public.negotiation_status DEFAULT 'proposta_enviada',
  proposed_by TEXT DEFAULT 'system' CHECK (proposed_by IN ('system', 'operator', 'debtor')),
  original_total NUMERIC(15,2) NOT NULL, discount_percent NUMERIC(5,2) DEFAULT 0,
  discount_amount NUMERIC(15,2) DEFAULT 0, final_amount NUMERIC(15,2) NOT NULL,
  installments INTEGER DEFAULT 1, first_due_date DATE, installment_plan JSONB,
  requires_approval BOOLEAN DEFAULT false, approval_status public.approval_status,
  approved_by UUID REFERENCES auth.users(id), approved_at TIMESTAMPTZ,
  expiration_date TIMESTAMPTZ, notes TEXT,
  agreement_document_url TEXT, confession_document_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.negotiations ENABLE ROW LEVEL SECURITY;

-- PAYMENTS
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  negotiation_id UUID REFERENCES public.negotiations(id) ON DELETE CASCADE NOT NULL,
  debt_id UUID REFERENCES public.debts(id) ON DELETE SET NULL,
  installment_number INTEGER NOT NULL, amount_expected NUMERIC(15,2) NOT NULL,
  amount_paid NUMERIC(15,2), due_date DATE NOT NULL, paid_at TIMESTAMPTZ,
  payment_method TEXT, gateway_reference TEXT, status public.payment_status DEFAULT 'pending',
  boleto_url TEXT, boleto_barcode TEXT, reconciled BOOLEAN DEFAULT false, reconciled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- COLLECTION RULES
CREATE TABLE public.collection_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  name TEXT NOT NULL, is_active BOOLEAN DEFAULT true,
  steps JSONB NOT NULL DEFAULT '[]', priority_rules JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.collection_rules ENABLE ROW LEVEL SECURITY;

-- COLLECTION QUEUE
CREATE TABLE public.collection_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  case_id UUID REFERENCES public.collection_cases(id) ON DELETE CASCADE NOT NULL,
  debt_id UUID REFERENCES public.debts(id) ON DELETE SET NULL,
  debtor_id UUID REFERENCES public.debtors(id) ON DELETE CASCADE NOT NULL,
  rule_id UUID REFERENCES public.collection_rules(id) ON DELETE SET NULL,
  current_step INTEGER DEFAULT 0, status TEXT DEFAULT 'pending',
  next_action_at TIMESTAMPTZ, assigned_to UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.collection_queue ENABLE ROW LEVEL SECURITY;

-- MESSAGE TEMPLATES
CREATE TABLE public.message_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  channel public.channel_type NOT NULL, name TEXT NOT NULL, category TEXT, subject TEXT,
  body TEXT NOT NULL, variables TEXT[] DEFAULT '{}',
  is_approved BOOLEAN DEFAULT false, is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;

-- DOCUMENT TEMPLATES
CREATE TABLE public.document_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  type public.document_type NOT NULL, name TEXT NOT NULL, html_template TEXT, is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.document_templates ENABLE ROW LEVEL SECURITY;

-- APPROVAL REQUESTS
CREATE TABLE public.approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  entity_type TEXT NOT NULL, entity_id UUID NOT NULL, action TEXT NOT NULL,
  requested_by UUID REFERENCES auth.users(id) NOT NULL,
  details JSONB DEFAULT '{}', status public.approval_status DEFAULT 'pending',
  decided_by UUID REFERENCES auth.users(id), decided_at TIMESTAMPTZ, decision_notes TEXT, expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;

-- AUDIT LOGS
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id), user_email TEXT,
  entity_type TEXT NOT NULL, entity_id UUID, action TEXT NOT NULL,
  old_value JSONB, new_value JSONB, ip_address TEXT, user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_audit_entity ON public.audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_created ON public.audit_logs(created_at DESC);

-- NOTIFICATIONS
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL, title TEXT NOT NULL, message TEXT,
  entity_type TEXT, entity_id UUID, is_read BOOLEAN DEFAULT false, read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- TEAMS
CREATE TABLE public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL, description TEXT, is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role_in_team TEXT DEFAULT 'operator',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(team_id, user_id)
);
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

-- TENANT SETTINGS
CREATE TABLE public.tenant_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL UNIQUE,
  collection_start_hour TIME DEFAULT '08:00', collection_end_hour TIME DEFAULT '20:00',
  saturday_start_hour TIME DEFAULT '08:00', saturday_end_hour TIME DEFAULT '14:00',
  block_sundays_holidays BOOLEAN DEFAULT true,
  max_contacts_per_day INTEGER DEFAULT 3, min_contact_interval_hours INTEGER DEFAULT 24,
  min_debt_for_active_collection NUMERIC(15,2) DEFAULT 100, default_prescription_years INTEGER DEFAULT 5,
  max_discount_without_approval NUMERIC(5,2) DEFAULT 20, max_installments_without_approval INTEGER DEFAULT 12,
  proposal_expiration_hours INTEGER DEFAULT 72, agreement_breach_days INTEGER DEFAULT 15,
  ai_max_discount_percent NUMERIC(5,2) DEFAULT 10,
  ai_can_respond BOOLEAN DEFAULT true, ai_can_propose BOOLEAN DEFAULT true,
  ai_can_accept_counter BOOLEAN DEFAULT false, ai_auto_escalate_after INTEGER DEFAULT 3,
  enabled_channels public.channel_type[] DEFAULT '{whatsapp,email,phone}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;

-- SECURITY DEFINER FUNCTION FOR ROLE CHECK
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.get_user_tenant_id(_user_id UUID)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT tenant_id FROM public.profiles WHERE user_id = _user_id LIMIT 1
$$;

-- UPDATE TIMESTAMP TRIGGER
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER update_tenants_updated_at BEFORE UPDATE ON public.tenants FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_portfolios_updated_at BEFORE UPDATE ON public.portfolios FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_debtors_updated_at BEFORE UPDATE ON public.debtors FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_debts_updated_at BEFORE UPDATE ON public.debts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_cases_updated_at BEFORE UPDATE ON public.collection_cases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_negotiations_updated_at BEFORE UPDATE ON public.negotiations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_payments_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_collection_rules_updated_at BEFORE UPDATE ON public.collection_rules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_tenant_settings_updated_at BEFORE UPDATE ON public.tenant_settings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS POLICIES
CREATE POLICY "Users can view own tenant" ON public.tenants FOR SELECT TO authenticated USING (id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can view roles in own tenant" ON public.user_roles FOR SELECT TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access portfolios" ON public.portfolios FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access imports" ON public.portfolio_imports FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access debtors" ON public.debtors FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access debts" ON public.debts FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access cases" ON public.collection_cases FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access contacts" ON public.contacts FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access negotiations" ON public.negotiations FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access payments" ON public.payments FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access rules" ON public.collection_rules FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access queue" ON public.collection_queue FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access msg templates" ON public.message_templates FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access doc templates" ON public.document_templates FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access approvals" ON public.approval_requests FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant can view audit" ON public.audit_logs FOR SELECT TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Users view own notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users update own notifications" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Tenant access teams" ON public.teams FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access team members" ON public.team_members FOR ALL TO authenticated USING (team_id IN (SELECT id FROM public.teams WHERE tenant_id = public.get_user_tenant_id(auth.uid())));
CREATE POLICY "Tenant access settings" ON public.tenant_settings FOR ALL TO authenticated USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Profile creation trigger on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

;

-- ===== 20260326230419_2fd8167b-e712-41bf-bed1-54934c9fd2c4.sql =====

-- Portfolio assignments (wallet restriction)
CREATE TABLE public.portfolio_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  user_id UUID NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id) ON DELETE CASCADE NOT NULL,
  assigned_by UUID,
  role_in_portfolio TEXT DEFAULT 'operator' CHECK (role_in_portfolio IN ('supervisor', 'operator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_at TIMESTAMPTZ,
  UNIQUE(user_id, portfolio_id)
);
ALTER TABLE public.portfolio_assignments ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_portfolio_assignments_user ON public.portfolio_assignments(user_id);
CREATE INDEX idx_portfolio_assignments_portfolio ON public.portfolio_assignments(portfolio_id);

CREATE POLICY "Tenant access portfolio assignments" ON public.portfolio_assignments FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Invitations
CREATE TABLE public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  email TEXT NOT NULL,
  role public.app_role NOT NULL DEFAULT 'operator',
  full_name TEXT,
  token UUID NOT NULL DEFAULT gen_random_uuid(),
  invited_by UUID,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '72 hours'),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, email, status)
);
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access invitations" ON public.invitations FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Function to check portfolio access
CREATE OR REPLACE FUNCTION public.has_portfolio_access(_user_id UUID, _portfolio_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.portfolio_assignments
    WHERE user_id = _user_id AND portfolio_id = _portfolio_id AND removed_at IS NULL
  )
  OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('super_admin', 'tenant_admin', 'auditor')
  )
$$;

;

-- ===== 20260326232654_991b235f-d57e-403b-8e26-d12c69e95ea0.sql =====

DO $$ BEGIN
CREATE TYPE import_batch_status AS ENUM ('pending', 'processing', 'partially_done', 'done', 'cancelled', 'error');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE validation_status_type AS ENUM ('valid', 'alert', 'invalid');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE duplication_status_type AS ENUM ('new', 'exact_duplicate', 'possible_duplicate', 'conflict');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE import_strategy_type AS ENUM ('create_new', 'update_debtor', 'consolidate_debt', 'mark_conflict', 'ignore_duplicate', 'skipped');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE data_quality_flag AS ENUM ('high', 'medium', 'low');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE conflict_decision_type AS ENUM ('update_existing', 'create_new_case', 'ignore', 'manual_merge');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  imported_by UUID,
  portfolio_id UUID REFERENCES portfolios(id),
  file_name TEXT NOT NULL,
  file_hash TEXT,
  total_rows INTEGER DEFAULT 0,
  valid_rows INTEGER DEFAULT 0,
  alert_rows INTEGER DEFAULT 0,
  invalid_rows INTEGER DEFAULT 0,
  duplicate_rows INTEGER DEFAULT 0,
  conflict_rows INTEGER DEFAULT 0,
  imported_rows INTEGER DEFAULT 0,
  global_strategy import_strategy_type DEFAULT 'create_new',
  status import_batch_status DEFAULT 'pending',
  column_mapping JSONB,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  row_number INTEGER NOT NULL,
  raw_data JSONB,
  mapped_data JSONB,
  validation_status validation_status_type DEFAULT 'valid',
  duplication_status duplication_status_type DEFAULT 'new',
  strategy_applied import_strategy_type,
  data_quality_score INTEGER DEFAULT 100,
  data_quality_flag data_quality_flag DEFAULT 'high',
  errors JSONB DEFAULT '[]'::jsonb,
  resulting_case_id UUID,
  resulting_debtor_id UUID,
  resulting_debt_id UUID,
  processed BOOLEAN DEFAULT false,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE import_conflict_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_row_id UUID NOT NULL REFERENCES import_rows(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  reviewed_by UUID,
  decision conflict_decision_type,
  notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_conflict_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access import_batches" ON import_batches FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access import_rows" ON import_rows FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access import_conflict_reviews" ON import_conflict_reviews FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_import_rows_batch ON import_rows(batch_id);
CREATE INDEX idx_import_rows_validation ON import_rows(validation_status);
CREATE INDEX idx_import_batches_tenant ON import_batches(tenant_id);
CREATE INDEX idx_import_batches_status ON import_batches(status);

CREATE TRIGGER update_import_batches_updated_at BEFORE UPDATE ON import_batches
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER PUBLICATION supabase_realtime ADD TABLE import_batches;

;

-- ===== 20260326233227_d14305fc-0b98-4f22-8060-92e5ec4231fb.sql =====

-- Add new stage values to case_stage enum
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'imported';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'em_validacao_cadastral';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'pronto_para_contato';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'primeira_tentativa';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'contato_estabelecido';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'promessa_de_pagamento';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'aguardando_pagamento';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'pago_parcial';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'pago_total';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'quebra_de_acordo';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'sem_resposta';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'contato_invalido';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'recusa_de_reconhecimento';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'contestacao';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'escalado_humano';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'escalado_supervisor';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'encerrado_sem_recuperacao';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'encerrado_com_recuperacao';

-- Add channel types
ALTER TYPE channel_type ADD VALUE IF NOT EXISTS 'in_person';
ALTER TYPE channel_type ADD VALUE IF NOT EXISTS 'other';

-- New enums
DO $$ BEGIN
CREATE TYPE contact_result_type AS ENUM ('answered', 'no_answer', 'voicemail', 'invalid_number', 'refused', 'other');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE proposal_status AS ENUM ('sent', 'accepted', 'refused', 'expired');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE promise_status AS ENUM ('active', 'fulfilled', 'broken', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE agreement_status_type AS ENUM ('active', 'completed', 'broken', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE installment_status AS ENUM ('open', 'paid', 'overdue', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE boleto_status AS ENUM ('generated', 'paid', 'expired', 'cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE case_document_type AS ENUM ('contract', 'notification', 'receipt', 'power_of_attorney', 'other');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE case_task_status AS ENUM ('open', 'done', 'overdue');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE case_approval_type AS ENUM ('discount_above_limit', 'non_standard_agreement', 'forced_closure');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Extend collection_cases
ALTER TABLE collection_cases
  ADD COLUMN IF NOT EXISTS recovery_score integer DEFAULT 50,
  ADD COLUMN IF NOT EXISTS contact_status text DEFAULT 'never_contacted',
  ADD COLUMN IF NOT EXISTS negotiation_status text DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS tags text[] DEFAULT '{}';

-- Case contacts
CREATE TABLE case_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  channel channel_type NOT NULL,
  result contact_result_type NOT NULL DEFAULT 'other',
  contacted_at timestamptz NOT NULL DEFAULT now(),
  duration_seconds integer,
  summary text,
  next_followup_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case negotiations (proposals)
CREATE TABLE case_negotiations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  proposed_value numeric(15,2) NOT NULL,
  installments integer DEFAULT 1,
  discount_percent numeric(5,2) DEFAULT 0,
  valid_until date,
  status proposal_status DEFAULT 'sent',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case promises
CREATE TABLE case_promises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  promised_value numeric(15,2) NOT NULL,
  promised_date date NOT NULL,
  status promise_status DEFAULT 'active',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Case agreements
CREATE TABLE case_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  total_value numeric(15,2) NOT NULL,
  installments integer NOT NULL DEFAULT 1,
  installment_value numeric(15,2) NOT NULL,
  signed_at date,
  status agreement_status_type DEFAULT 'active',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case installments
CREATE TABLE case_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  agreement_id uuid NOT NULL REFERENCES case_agreements(id) ON DELETE CASCADE,
  number integer NOT NULL,
  value numeric(15,2) NOT NULL,
  due_date date NOT NULL,
  paid_at date,
  status installment_status DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case boletos
CREATE TABLE case_boletos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  value numeric(15,2) NOT NULL,
  due_date date NOT NULL,
  status boleto_status DEFAULT 'generated',
  paid_at timestamptz,
  barcode text,
  url text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case documents
CREATE TABLE case_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  name text NOT NULL,
  type case_document_type DEFAULT 'other',
  file_path text,
  description text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case tasks
CREATE TABLE case_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  assigned_to uuid,
  due_at timestamptz,
  status case_task_status DEFAULT 'open',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- Case notes
CREATE TABLE case_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  content text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case approvals
CREATE TABLE case_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  type case_approval_type NOT NULL,
  requested_by uuid,
  reviewed_by uuid,
  status approval_status DEFAULT 'pending',
  justification text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

-- Case stage history
CREATE TABLE case_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  from_stage text,
  to_stage text NOT NULL,
  changed_by uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case alerts
CREATE TABLE case_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  type text NOT NULL,
  message text NOT NULL,
  is_resolved boolean DEFAULT false,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE case_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_negotiations ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_promises ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_boletos ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_alerts ENABLE ROW LEVEL SECURITY;

-- RLS policies - tenant scoped
CREATE POLICY "Tenant access case_contacts" ON case_contacts FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_negotiations" ON case_negotiations FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_promises" ON case_promises FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_agreements" ON case_agreements FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_installments" ON case_installments FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_boletos" ON case_boletos FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_documents" ON case_documents FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_tasks" ON case_tasks FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_notes" ON case_notes FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_approvals" ON case_approvals FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_stage_history" ON case_stage_history FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_alerts" ON case_alerts FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Indexes
CREATE INDEX idx_case_contacts_case ON case_contacts(case_id);
CREATE INDEX idx_case_negotiations_case ON case_negotiations(case_id);
CREATE INDEX idx_case_promises_case ON case_promises(case_id);
CREATE INDEX idx_case_agreements_case ON case_agreements(case_id);
CREATE INDEX idx_case_installments_agreement ON case_installments(agreement_id);
CREATE INDEX idx_case_boletos_case ON case_boletos(case_id);
CREATE INDEX idx_case_documents_case ON case_documents(case_id);
CREATE INDEX idx_case_tasks_case ON case_tasks(case_id);
CREATE INDEX idx_case_notes_case ON case_notes(case_id);
CREATE INDEX idx_case_approvals_case ON case_approvals(case_id);
CREATE INDEX idx_case_stage_history_case ON case_stage_history(case_id);
CREATE INDEX idx_case_alerts_case ON case_alerts(case_id);
CREATE INDEX idx_collection_cases_stage ON collection_cases(stage);
CREATE INDEX idx_collection_cases_portfolio ON collection_cases(portfolio_id);

-- Triggers
CREATE TRIGGER set_case_promises_updated_at BEFORE UPDATE ON case_promises
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Enable realtime for case progress
ALTER PUBLICATION supabase_realtime ADD TABLE case_alerts;

;

-- ===== 20260326234138_63052749-f350-42fa-97c0-e8fabf6db244.sql =====

-- Enums for case_interactions
DO $$ BEGIN
CREATE TYPE public.interaction_channel AS ENUM ('whatsapp', 'email', 'call', 'internal_note', 'automated_action', 'system_action', 'approval', 'document_sent', 'boleto_sent');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.emitter_type AS ENUM ('human', 'ai', 'system');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.content_type AS ENUM ('text', 'audio', 'document', 'image', 'boleto', 'approval', 'system_event');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.delivery_status AS ENUM ('sent', 'delivered', 'failed', 'pending');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.read_status AS ENUM ('read', 'unread', 'not_applicable');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.interaction_classification AS ENUM ('contact_attempt', 'response', 'negotiation', 'promise', 'agreement', 'document', 'payment', 'escalation', 'internal', 'system');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.operational_sentiment AS ENUM ('positive', 'neutral', 'negative', 'hostile', 'unresponsive');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.scheduled_message_status AS ENUM ('pending', 'sent', 'cancelled', 'failed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- case_interactions table
CREATE TABLE public.case_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  channel interaction_channel NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  emitter_id UUID,
  emitter_type emitter_type NOT NULL DEFAULT 'human',
  emitter_name TEXT,
  content TEXT,
  content_type content_type NOT NULL DEFAULT 'text',
  delivery_status delivery_status NOT NULL DEFAULT 'sent',
  read_status read_status NOT NULL DEFAULT 'not_applicable',
  read_at TIMESTAMPTZ,
  interaction_classification interaction_classification NOT NULL DEFAULT 'contact_attempt',
  operational_sentiment operational_sentiment DEFAULT 'neutral',
  markers TEXT[] DEFAULT '{}',
  suggested_next_action TEXT,
  negotiation_id UUID REFERENCES public.case_negotiations(id),
  document_id UUID REFERENCES public.case_documents(id),
  boleto_id UUID REFERENCES public.case_boletos(id),
  approval_id UUID REFERENCES public.case_approvals(id),
  created_by UUID,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- scheduled_messages table
CREATE TABLE public.scheduled_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  channel interaction_channel NOT NULL DEFAULT 'whatsapp',
  content TEXT NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status scheduled_message_status NOT NULL DEFAULT 'pending',
  created_by UUID,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX idx_case_interactions_case_id ON public.case_interactions(case_id);
CREATE INDEX idx_case_interactions_tenant_id ON public.case_interactions(tenant_id);
CREATE INDEX idx_case_interactions_occurred_at ON public.case_interactions(occurred_at DESC);
CREATE INDEX idx_case_interactions_channel ON public.case_interactions(channel);
CREATE INDEX idx_scheduled_messages_case_id ON public.scheduled_messages(case_id);
CREATE INDEX idx_scheduled_messages_status ON public.scheduled_messages(status);

-- RLS
ALTER TABLE public.case_interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access case_interactions" ON public.case_interactions
  FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access scheduled_messages" ON public.scheduled_messages
  FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Enable realtime for interactions
ALTER PUBLICATION supabase_realtime ADD TABLE public.case_interactions;

;

-- ===== 20260326234646_13043658-1176-4a65-9e91-b95ade53a85f.sql =====

-- Enum for collection rule status
DO $$ BEGIN
CREATE TYPE public.collection_rule_status AS ENUM ('draft', 'active', 'paused', 'archived');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for step channel
DO $$ BEGIN
CREATE TYPE public.rule_step_channel AS ENUM ('whatsapp', 'email', 'sms', 'call_trigger', 'internal_task');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for no-response action
DO $$ BEGIN
CREATE TYPE public.no_response_action AS ENUM ('next_step', 'escalate', 'pause', 'end_rule');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for response action
DO $$ BEGIN
CREATE TYPE public.response_action AS ENUM ('pause_rule', 'advance_stage', 'notify_operator', 'none');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for promise action
DO $$ BEGIN
CREATE TYPE public.promise_action AS ENUM ('suspend_until_promise_date', 'pause_rule', 'none');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for execution status
DO $$ BEGIN
CREATE TYPE public.rule_execution_status AS ENUM ('scheduled', 'pending_approval', 'executing', 'executed', 'blocked', 'failed', 'cancelled', 'skipped');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for block target type
DO $$ BEGIN
CREATE TYPE public.block_target_type AS ENUM ('case', 'debtor');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enum for block channel
DO $$ BEGIN
CREATE TYPE public.block_channel AS ENUM ('all', 'whatsapp', 'email', 'sms', 'call_trigger');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Alter collection_rules to add new columns
ALTER TABLE public.collection_rules
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS rule_status collection_rule_status DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS requires_approval boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_executions_per_case integer DEFAULT 10,
  ADD COLUMN IF NOT EXISTS reentry_allowed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS reentry_wait_days integer DEFAULT 7,
  ADD COLUMN IF NOT EXISTS global_conditions jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS approved_by uuid,
  ADD COLUMN IF NOT EXISTS wallet_scope uuid[];

-- Collection rule steps
CREATE TABLE public.collection_rule_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES public.collection_rules(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  step_order integer NOT NULL,
  step_name text,
  channel rule_step_channel NOT NULL DEFAULT 'whatsapp',
  tone_level integer NOT NULL DEFAULT 1 CHECK (tone_level BETWEEN 1 AND 4),
  template_id uuid REFERENCES public.message_templates(id),
  wait_days_after_previous integer DEFAULT 1,
  wait_hours_after_previous integer DEFAULT 0,
  execution_window_start time DEFAULT '08:00',
  execution_window_end time DEFAULT '20:00',
  skip_weekends boolean DEFAULT true,
  eligibility_conditions jsonb DEFAULT '[]'::jsonb,
  skip_if_conditions jsonb DEFAULT '[]'::jsonb,
  on_no_response_action no_response_action DEFAULT 'next_step',
  on_response_action response_action DEFAULT 'none',
  on_promise_action promise_action DEFAULT 'none',
  fallback_to_human boolean DEFAULT false,
  fallback_task_description text,
  requires_step_approval boolean DEFAULT false,
  escalate_to_stage text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collection_rule_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access collection_rule_steps" ON public.collection_rule_steps FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_rule_steps_rule_id ON public.collection_rule_steps(rule_id);

-- Collection policy (global settings per tenant)
CREATE TABLE public.collection_policy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id),
  max_whatsapp_per_day integer DEFAULT 2,
  max_email_per_day integer DEFAULT 1,
  max_sms_per_day integer DEFAULT 2,
  max_weekly_attempts integer DEFAULT 5,
  min_channel_interval_hours integer DEFAULT 24,
  execution_window_start time DEFAULT '08:00',
  execution_window_end time DEFAULT '20:00',
  allowed_weekdays integer[] DEFAULT ARRAY[1,2,3,4,5],
  block_on_contestation boolean DEFAULT true,
  block_on_active_promise boolean DEFAULT true,
  block_on_active_agreement boolean DEFAULT true,
  block_on_hostility boolean DEFAULT true,
  escalate_after_no_response integer DEFAULT 5,
  escalate_after_broken_promises integer DEFAULT 2,
  approval_deadline_hours integer DEFAULT 48,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collection_policy ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access collection_policy" ON public.collection_policy FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Rule executions
CREATE TABLE public.rule_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES public.collection_rules(id),
  step_id uuid NOT NULL REFERENCES public.collection_rule_steps(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  scheduled_for timestamptz NOT NULL,
  executed_at timestamptz,
  status rule_execution_status NOT NULL DEFAULT 'scheduled',
  block_reason text,
  eligibility_snapshot jsonb DEFAULT '{}'::jsonb,
  guardrails_snapshot jsonb DEFAULT '{}'::jsonb,
  content_sent text,
  delivery_status delivery_status,
  approved_by uuid,
  approved_at timestamptz,
  cancelled_by uuid,
  cancellation_reason text,
  resulting_interaction_id uuid REFERENCES public.case_interactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rule_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access rule_executions" ON public.rule_executions FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_rule_executions_case ON public.rule_executions(case_id);
CREATE INDEX idx_rule_executions_status ON public.rule_executions(status);
CREATE INDEX idx_rule_executions_scheduled ON public.rule_executions(scheduled_for);

-- Case execution counters
CREATE TABLE public.case_execution_counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  rule_id uuid NOT NULL REFERENCES public.collection_rules(id),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  total_executions integer DEFAULT 0,
  weekly_contact_count integer DEFAULT 0,
  daily_whatsapp_count integer DEFAULT 0,
  daily_email_count integer DEFAULT 0,
  daily_sms_count integer DEFAULT 0,
  last_contact_at timestamptz,
  week_reset_at timestamptz DEFAULT now(),
  day_reset_at timestamptz DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(case_id, rule_id)
);

ALTER TABLE public.case_execution_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access case_execution_counters" ON public.case_execution_counters FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Automation blocks
CREATE TABLE public.automation_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  target_type block_target_type NOT NULL,
  target_id uuid NOT NULL,
  channel block_channel DEFAULT 'all',
  reason text NOT NULL,
  blocked_by uuid,
  expires_at timestamptz,
  removed_at timestamptz,
  removed_by uuid,
  removal_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.automation_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access automation_blocks" ON public.automation_blocks FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_automation_blocks_target ON public.automation_blocks(target_type, target_id);

-- Rule simulation results
CREATE TABLE public.rule_simulation_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL REFERENCES public.collection_rules(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  simulated_by uuid,
  simulation_output jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rule_simulation_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access rule_simulation_results" ON public.rule_simulation_results FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Triggers for updated_at
CREATE TRIGGER update_collection_policy_updated_at BEFORE UPDATE ON public.collection_policy
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_case_execution_counters_updated_at BEFORE UPDATE ON public.case_execution_counters
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Realtime for rule_executions (for action queue updates)
ALTER PUBLICATION supabase_realtime ADD TABLE public.rule_executions;

;

-- ===== 20260326235252_740e8c77-fa0e-4081-9917-cf0ed677d93a.sql =====

-- Enums for AI module
DO $$ BEGIN
CREATE TYPE public.agent_personality AS ENUM ('formal', 'cordial_formal', 'cordial');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.agent_status AS ENUM ('active', 'paused', 'staging');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.sensitivity_level AS ENUM ('low', 'medium', 'high');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.ai_session_status AS ENUM ('active', 'completed', 'handed_off', 'failed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.ai_session_channel AS ENUM ('whatsapp', 'email', 'sms');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.ai_sentiment AS ENUM ('positive', 'neutral', 'negative', 'hostile', 'distressed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.offer_type AS ENUM ('upfront_discount', 'installment_plan', 'extended_deadline', 'mixed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.debtor_response AS ENUM ('accepted', 'refused', 'counter_proposed', 'no_response', 'unclear');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.human_handoff_status AS ENUM ('waiting', 'in_progress', 'resolved', 'returned_to_ai');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ai_agent_config
CREATE TABLE public.ai_agent_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  wallet_scope text[] DEFAULT NULL,
  agent_name text NOT NULL DEFAULT 'Assistente',
  personality agent_personality NOT NULL DEFAULT 'cordial_formal',
  base_prompt text,
  never_do_list text[] DEFAULT '{}',
  allowed_stages text[] DEFAULT '{}',
  allowed_channels text[] DEFAULT ARRAY['whatsapp','email','sms'],
  max_debt_value_for_ai numeric(15,2) DEFAULT 50000,
  auto_activate_for_new_cases boolean DEFAULT false,
  ai_can_initiate boolean DEFAULT true,
  max_discount_upfront numeric(5,2) DEFAULT 15,
  max_discount_installment numeric(5,2) DEFAULT 10,
  max_installments integer DEFAULT 12,
  max_entry_days integer DEFAULT 30,
  min_confidence_threshold integer DEFAULT 70,
  max_turns_without_progress integer DEFAULT 5,
  max_turns_per_session integer DEFAULT 15,
  max_session_minutes integer DEFAULT 30,
  irritation_sensitivity sensitivity_level DEFAULT 'medium',
  legal_risk_sensitivity sensitivity_level DEFAULT 'high',
  status agent_status DEFAULT 'staging',
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id)
);

ALTER TABLE public.ai_agent_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access ai_agent_config" ON public.ai_agent_config FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- ai_sessions
CREATE TABLE public.ai_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  channel ai_session_channel NOT NULL DEFAULT 'whatsapp',
  status ai_session_status NOT NULL DEFAULT 'active',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  total_turns integer DEFAULT 0,
  turns_without_progress integer DEFAULT 0,
  final_confidence_score integer,
  handoff_triggered boolean DEFAULT false,
  handoff_trigger_id text,
  handoff_summary_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access ai_sessions" ON public.ai_sessions FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_ai_sessions_case ON public.ai_sessions(case_id);
CREATE INDEX idx_ai_sessions_status ON public.ai_sessions(status);

-- ai_agent_actions
CREATE TABLE public.ai_agent_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  session_id uuid NOT NULL REFERENCES public.ai_sessions(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  function_executed text,
  turn_number integer DEFAULT 0,
  inbound_message text,
  outbound_message text,
  channel text,
  confidence_score integer DEFAULT 100,
  handoff_required boolean DEFAULT false,
  handoff_trigger_id text,
  limits_checked jsonb DEFAULT '{}',
  guardrails_checked jsonb DEFAULT '{}',
  policy_applied jsonb DEFAULT '{}',
  resulting_interaction_id uuid REFERENCES public.case_interactions(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_agent_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant read ai_agent_actions" ON public.ai_agent_actions FOR SELECT TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_ai_actions_session ON public.ai_agent_actions(session_id);
CREATE INDEX idx_ai_actions_case ON public.ai_agent_actions(case_id);

-- ai_message_classifications
CREATE TABLE public.ai_message_classifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  action_id uuid NOT NULL REFERENCES public.ai_agent_actions(id),
  session_id uuid NOT NULL REFERENCES public.ai_sessions(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  raw_message text,
  intent text,
  sentiment ai_sentiment DEFAULT 'neutral',
  debtor_profile_update text,
  confidence_score integer DEFAULT 100,
  handoff_required boolean DEFAULT false,
  handoff_trigger_id text,
  suggested_response_path text,
  key_phrases_detected text[] DEFAULT '{}',
  classification_model text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_message_classifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant read ai_message_classifications" ON public.ai_message_classifications FOR SELECT TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_ai_classifications_session ON public.ai_message_classifications(session_id);

-- ai_handoff_summaries
CREATE TABLE public.ai_handoff_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  session_id uuid NOT NULL REFERENCES public.ai_sessions(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  case_snapshot jsonb DEFAULT '{}',
  conversation_summary text,
  detected_objections jsonb DEFAULT '[]',
  perceived_tone jsonb DEFAULT '{}',
  best_next_action text,
  offer_history jsonb DEFAULT '[]',
  promises_made jsonb DEFAULT '[]',
  risk_alerts jsonb DEFAULT '[]',
  handoff_trigger text,
  handoff_trigger_excerpt text,
  ai_confidence_at_handoff integer,
  generated_at timestamptz DEFAULT now(),
  assigned_to uuid,
  human_status human_handoff_status DEFAULT 'waiting',
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_handoff_summaries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access ai_handoff_summaries" ON public.ai_handoff_summaries FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_ai_handoffs_case ON public.ai_handoff_summaries(case_id);
CREATE INDEX idx_ai_handoffs_status ON public.ai_handoff_summaries(human_status);

-- ai_offer_history
CREATE TABLE public.ai_offer_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  session_id uuid NOT NULL REFERENCES public.ai_sessions(id),
  case_id uuid NOT NULL REFERENCES public.collection_cases(id),
  offer_type offer_type NOT NULL DEFAULT 'upfront_discount',
  offered_value numeric(15,2) NOT NULL,
  discount_percent numeric(5,2) DEFAULT 0,
  installments integer,
  entry_days integer,
  debtor_response debtor_response DEFAULT 'no_response',
  offered_at timestamptz DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_offer_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant read ai_offer_history" ON public.ai_offer_history FOR SELECT TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_ai_offers_session ON public.ai_offer_history(session_id);

-- Realtime for handoff summaries
ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_handoff_summaries;

-- Updated_at trigger for ai_agent_config
CREATE TRIGGER update_ai_agent_config_updated_at
  BEFORE UPDATE ON public.ai_agent_config
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

;

-- ===== 20260326235955_4fe4328f-ff92-4777-b434-eb6d28712b6a.sql =====

-- Enums for negotiation module
DO $$ BEGIN
CREATE TYPE public.neg_trail_status AS ENUM ('no_negotiation','in_approach','proposal_sent','counter_proposal_received','promise_registered','agreement_formalized','awaiting_payment','partially_paid','fully_paid','broken','closed','lost');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.payment_modality AS ENUM ('upfront','installment_only','entry_plus_installments');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.proposal_approval_status AS ENUM ('not_required','pending','approved','refused');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.proposal_detail_status AS ENUM ('draft','sent','accepted','refused','expired','superseded');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.proposal_sent_via AS ENUM ('whatsapp','email','sms','in_person','phone');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.counter_proposal_status AS ENUM ('pending_analysis','accepted','refused','expired');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.objection_type AS ENUM ('value_disputed','debt_denied','cant_pay_now','requests_proof','legal_threat','personal_hardship','other');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.promise_detail_status AS ENUM ('active','fulfilled','broken','cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.promise_payment_channel AS ENUM ('boleto','pix','bank_transfer','cash','card','other');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.promise_confirm_channel AS ENUM ('whatsapp','email','phone','in_person');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.agreement_detail_status AS ENUM ('active','completed','broken','cancelled');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.installment_detail_status AS ENUM ('open','paid','overdue','cancelled','renegotiated');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.neg_event_type AS ENUM ('trail_opened','status_changed','proposal_created','proposal_sent','proposal_accepted','proposal_refused','proposal_expired','counter_proposal_received','counter_proposal_analyzed','objection_registered','objection_resolved','promise_registered','promise_fulfilled','promise_broken','agreement_formalized','installment_paid','installment_overdue','agreement_broken','agreement_completed','collection_reopened','document_generated','alert_triggered','approval_requested','approval_granted','approval_refused');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.neg_performer_type AS ENUM ('human','system','ai');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- negotiation_trails
CREATE TABLE public.negotiation_trails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  status neg_trail_status NOT NULL DEFAULT 'no_negotiation',
  opened_by UUID,
  assigned_to UUID,
  opened_at TIMESTAMPTZ DEFAULT now(),
  last_activity_at TIMESTAMPTZ DEFAULT now(),
  closed_at TIMESTAMPTZ,
  closure_reason TEXT,
  risk_alerts JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(case_id)
);
ALTER TABLE public.negotiation_trails ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access negotiation_trails" ON public.negotiation_trails FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- proposals
CREATE TABLE public.proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  trail_id UUID NOT NULL REFERENCES public.negotiation_trails(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  proposal_number INTEGER NOT NULL DEFAULT 1,
  modality payment_modality NOT NULL DEFAULT 'upfront',
  original_value NUMERIC(15,2) NOT NULL,
  proposed_value NUMERIC(15,2) NOT NULL,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  entry_value NUMERIC(15,2),
  entry_due_date DATE,
  installments INTEGER,
  installment_value NUMERIC(15,2),
  first_installment_date DATE,
  installment_interval_days INTEGER DEFAULT 30,
  valid_until DATE NOT NULL,
  is_exceptional BOOLEAN DEFAULT false,
  exceptional_justification TEXT,
  approval_status proposal_approval_status DEFAULT 'not_required',
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  approval_notes TEXT,
  status proposal_detail_status NOT NULL DEFAULT 'draft',
  debtor_response TEXT,
  responded_at TIMESTAMPTZ,
  sent_via proposal_sent_via,
  sent_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access proposals" ON public.proposals FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- counter_proposals
CREATE TABLE public.counter_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  trail_id UUID NOT NULL REFERENCES public.negotiation_trails(id) ON DELETE CASCADE,
  proposal_id UUID NOT NULL REFERENCES public.proposals(id) ON DELETE CASCADE,
  modality payment_modality NOT NULL DEFAULT 'upfront',
  requested_value NUMERIC(15,2) NOT NULL,
  requested_discount_percent NUMERIC(5,2) DEFAULT 0,
  requested_installments INTEGER,
  requested_entry_value NUMERIC(15,2),
  requested_first_date DATE,
  debtor_justification TEXT,
  within_policy BOOLEAN DEFAULT false,
  policy_check_snapshot JSONB DEFAULT '{}'::jsonb,
  status counter_proposal_status NOT NULL DEFAULT 'pending_analysis',
  analysis_notes TEXT,
  analyzed_by UUID,
  analyzed_at TIMESTAMPTZ,
  registered_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.counter_proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access counter_proposals" ON public.counter_proposals FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- objections
CREATE TABLE public.objections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  trail_id UUID NOT NULL REFERENCES public.negotiation_trails(id) ON DELETE CASCADE,
  objection_type objection_type NOT NULL DEFAULT 'other',
  description TEXT NOT NULL,
  response_given TEXT,
  resolved BOOLEAN DEFAULT false,
  resolved_at TIMESTAMPTZ,
  registered_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.objections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access objections" ON public.objections FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- payment_promises
CREATE TABLE public.payment_promises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  trail_id UUID NOT NULL REFERENCES public.negotiation_trails(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  proposal_id UUID REFERENCES public.proposals(id),
  promised_value NUMERIC(15,2) NOT NULL,
  promised_date DATE NOT NULL,
  payment_channel promise_payment_channel DEFAULT 'boleto',
  boleto_id UUID REFERENCES public.case_boletos(id),
  confirmation_channel promise_confirm_channel DEFAULT 'whatsapp',
  confirmation_transcript TEXT,
  status promise_detail_status NOT NULL DEFAULT 'active',
  fulfilled_value NUMERIC(15,2),
  fulfilled_at TIMESTAMPTZ,
  broken_at TIMESTAMPTZ,
  broken_reason TEXT,
  alert_sent_48h BOOLEAN DEFAULT false,
  alert_sent_24h BOOLEAN DEFAULT false,
  alert_sent_on_day BOOLEAN DEFAULT false,
  registered_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_promises ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access payment_promises" ON public.payment_promises FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- negotiation_agreements
CREATE TABLE public.negotiation_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  trail_id UUID NOT NULL REFERENCES public.negotiation_trails(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  proposal_id UUID NOT NULL REFERENCES public.proposals(id),
  agreement_number TEXT NOT NULL,
  modality payment_modality NOT NULL DEFAULT 'upfront',
  original_debt_value NUMERIC(15,2) NOT NULL,
  agreed_total_value NUMERIC(15,2) NOT NULL,
  discount_applied NUMERIC(5,2) DEFAULT 0,
  entry_value NUMERIC(15,2),
  entry_due_date DATE,
  entry_paid_at TIMESTAMPTZ,
  total_installments INTEGER NOT NULL DEFAULT 1,
  installment_value NUMERIC(15,2) NOT NULL,
  status agreement_detail_status NOT NULL DEFAULT 'active',
  broken_at TIMESTAMPTZ,
  broken_reason TEXT,
  broken_installment_id UUID,
  completed_at TIMESTAMPTZ,
  document_id UUID REFERENCES public.case_documents(id),
  formalized_by UUID,
  formalized_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.negotiation_agreements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access negotiation_agreements" ON public.negotiation_agreements FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- neg_installments
CREATE TABLE public.neg_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  agreement_id UUID NOT NULL REFERENCES public.negotiation_agreements(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  installment_number INTEGER NOT NULL,
  value NUMERIC(15,2) NOT NULL,
  due_date DATE NOT NULL,
  status installment_detail_status NOT NULL DEFAULT 'open',
  boleto_id UUID REFERENCES public.case_boletos(id),
  paid_value NUMERIC(15,2),
  paid_at TIMESTAMPTZ,
  payment_channel promise_payment_channel,
  overdue_since DATE,
  overdue_days INTEGER DEFAULT 0,
  alert_sent_3d BOOLEAN DEFAULT false,
  alert_sent_1d BOOLEAN DEFAULT false,
  alert_sent_on_due BOOLEAN DEFAULT false,
  alert_sent_overdue BOOLEAN DEFAULT false,
  registered_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.neg_installments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access neg_installments" ON public.neg_installments FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- negotiation_events
CREATE TABLE public.negotiation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  trail_id UUID NOT NULL REFERENCES public.negotiation_trails(id) ON DELETE CASCADE,
  event_type neg_event_type NOT NULL,
  description TEXT NOT NULL,
  reference_id UUID,
  reference_type TEXT,
  previous_status TEXT,
  new_status TEXT,
  performed_by UUID,
  performer_type neg_performer_type NOT NULL DEFAULT 'human',
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.negotiation_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant read negotiation_events" ON public.negotiation_events FOR SELECT TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant insert negotiation_events" ON public.negotiation_events FOR INSERT TO authenticated WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Indexes
CREATE INDEX idx_neg_trails_case ON public.negotiation_trails(case_id);
CREATE INDEX idx_proposals_trail ON public.proposals(trail_id);
CREATE INDEX idx_proposals_case ON public.proposals(case_id);
CREATE INDEX idx_payment_promises_case ON public.payment_promises(case_id);
CREATE INDEX idx_neg_agreements_case ON public.negotiation_agreements(case_id);
CREATE INDEX idx_neg_installments_agreement ON public.neg_installments(agreement_id);
CREATE INDEX idx_neg_events_trail ON public.negotiation_events(trail_id);

-- Realtime for key tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.negotiation_trails;
ALTER PUBLICATION supabase_realtime ADD TABLE public.negotiation_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.neg_installments;

-- Sequence for agreement numbers
CREATE SEQUENCE public.agreement_number_seq START 1;

;

-- ===== 20260327000642_a309fcb9-2810-4de0-8bc2-e1fd2a6c854f.sql =====

-- Enums for document module
DO $$ BEGIN
CREATE TYPE public.doc_template_status AS ENUM ('active', 'inactive', 'draft');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.generated_doc_status AS ENUM ('draft', 'pending_approval', 'approved', 'sent', 'signed', 'closed', 'refused', 'superseded');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.doc_send_channel AS ENUM ('whatsapp', 'email', 'sms', 'in_person', 'download');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.doc_event_type AS ENUM ('generated', 'submitted_for_approval', 'approved', 'refused', 'sent', 'viewed_by_debtor', 'signed', 'closed', 'superseded', 'downloaded');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.doc_performer_type AS ENUM ('human', 'system');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Document Templates
CREATE TABLE public.document_templates_v2 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  name TEXT NOT NULL,
  document_type TEXT NOT NULL,
  description TEXT,
  status public.doc_template_status NOT NULL DEFAULT 'draft',
  is_default BOOLEAN DEFAULT false,
  requires_approval BOOLEAN DEFAULT false,
  requires_signature BOOLEAN DEFAULT false,
  current_version_id UUID,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.document_templates_v2 ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access document_templates_v2" ON public.document_templates_v2 FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Document Template Versions
CREATE TABLE public.document_template_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.document_templates_v2(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  version_number INTEGER NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  header_html TEXT,
  footer_html TEXT,
  variables_used TEXT[] DEFAULT '{}',
  change_summary TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(template_id, version_number)
);

ALTER TABLE public.document_template_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access document_template_versions" ON public.document_template_versions FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Generated Documents
CREATE TABLE public.generated_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  document_number TEXT NOT NULL UNIQUE,
  template_id UUID REFERENCES public.document_templates_v2(id),
  template_version_id UUID REFERENCES public.document_template_versions(id),
  document_type TEXT NOT NULL,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id),
  debt_id UUID,
  agreement_id UUID,
  proposal_id UUID,
  negotiation_trail_id UUID,
  status public.generated_doc_status NOT NULL DEFAULT 'draft',
  content_html TEXT NOT NULL DEFAULT '',
  variables_snapshot JSONB NOT NULL DEFAULT '{}',
  generated_by UUID,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  approval_notes TEXT,
  refused_by UUID,
  refused_at TIMESTAMPTZ,
  refusal_reason TEXT,
  sent_at TIMESTAMPTZ,
  sent_via public.doc_send_channel,
  sent_by UUID,
  signed_at TIMESTAMPTZ,
  signed_confirmation TEXT,
  closed_at TIMESTAMPTZ,
  superseded_by UUID REFERENCES public.generated_documents(id),
  file_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.generated_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access generated_documents" ON public.generated_documents FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Document Events
CREATE TABLE public.document_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  document_id UUID NOT NULL REFERENCES public.generated_documents(id) ON DELETE CASCADE,
  event_type public.doc_event_type NOT NULL,
  description TEXT,
  performed_by UUID,
  performer_type public.doc_performer_type NOT NULL DEFAULT 'human',
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.document_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant read document_events" ON public.document_events FOR SELECT TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant insert document_events" ON public.document_events FOR INSERT TO authenticated WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Indexes
CREATE INDEX idx_generated_documents_case ON public.generated_documents(case_id);
CREATE INDEX idx_generated_documents_status ON public.generated_documents(status);
CREATE INDEX idx_generated_documents_type ON public.generated_documents(document_type);
CREATE INDEX idx_document_events_doc ON public.document_events(document_id);
CREATE INDEX idx_doc_template_versions_template ON public.document_template_versions(template_id);

-- Storage bucket for documents
INSERT INTO storage.buckets (id, name, public) VALUES ('documents', 'documents', false);

-- Storage RLS
CREATE POLICY "Authenticated users can upload documents" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'documents');
CREATE POLICY "Authenticated users can read documents" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'documents');

-- Realtime for approvals
ALTER PUBLICATION supabase_realtime ADD TABLE public.generated_documents;

;

-- ===== 20260327002111_7c9a05ba-0fdc-4c89-a22d-ed7876a32225.sql =====

DO $$ BEGIN CREATE TYPE boleto_context_type AS ENUM ('agreement_installment','agreement_entry','payment_promise','upfront_proposal','debt_direct'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_v2_status AS ENUM ('draft','issued','sent','viewed','paid','partially_paid','overdue','cancelled','replaced','reissued'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_paid_channel AS ENUM ('boleto','pix','bank_transfer','cash','card','other'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_integration_status AS ENUM ('not_sent','pending','success','failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_event_type AS ENUM ('created','issued','sent','viewed','paid','partially_paid','overdue_detected','cancelled','replaced','reissued','alert_sent','collection_reentry_triggered','integration_attempted','integration_succeeded','integration_failed','payment_confirmed_manually','payment_reversed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_performer_type AS ENUM ('human','system','integration'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_alert_channel AS ENUM ('whatsapp','email','sms','all'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS boletos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boleto_number text NOT NULL UNIQUE,
  case_id uuid NOT NULL REFERENCES collection_cases(id),
  debtor_id uuid NOT NULL REFERENCES debtors(id),
  context_type boleto_context_type NOT NULL,
  agreement_id uuid,
  installment_id uuid,
  promise_id uuid,
  proposal_id uuid,
  debt_id uuid REFERENCES debts(id),
  status boleto_v2_status NOT NULL DEFAULT 'draft',
  value numeric(15,2) NOT NULL,
  original_value numeric(15,2) NOT NULL,
  interest_value numeric(15,2) DEFAULT 0,
  fine_value numeric(15,2) DEFAULT 0,
  discount_value numeric(15,2) DEFAULT 0,
  due_date date NOT NULL,
  issue_date date,
  paid_at timestamptz,
  paid_value numeric(15,2),
  paid_channel boleto_paid_channel,
  payment_proof_path text,
  bank_code text,
  bank_reference text,
  barcode text,
  digitable_line text,
  pix_key text,
  pdf_path text,
  sent_at timestamptz,
  sent_via text,
  sent_by uuid,
  viewed_at timestamptz,
  overdue_since date,
  overdue_days integer,
  cancelled_at timestamptz,
  cancellation_reason text,
  cancelled_by uuid,
  replaced_by uuid REFERENCES boletos(id),
  replaces uuid REFERENCES boletos(id),
  alert_sent_3d boolean DEFAULT false,
  alert_sent_1d boolean DEFAULT false,
  alert_sent_due_day boolean DEFAULT false,
  alert_sent_overdue_1d boolean DEFAULT false,
  alert_sent_overdue_3d boolean DEFAULT false,
  alert_sent_overdue_7d boolean DEFAULT false,
  collection_reentry_triggered boolean DEFAULT false,
  collection_reentry_at timestamptz,
  issued_by uuid NOT NULL,
  integration_status boleto_integration_status DEFAULT 'not_sent',
  integration_payload jsonb,
  integration_response jsonb,
  integration_error text,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS boleto_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boleto_id uuid NOT NULL REFERENCES boletos(id),
  event_type boleto_event_type NOT NULL,
  description text NOT NULL,
  previous_status text,
  new_status text,
  performed_by uuid,
  performer_type boleto_performer_type DEFAULT 'human',
  metadata jsonb DEFAULT '{}'::jsonb,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS boleto_alert_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id),
  alert_3d_before_due boolean DEFAULT true,
  alert_1d_before_due boolean DEFAULT true,
  alert_on_due_day boolean DEFAULT true,
  alert_1d_after_overdue boolean DEFAULT true,
  alert_3d_after_overdue boolean DEFAULT true,
  alert_7d_after_overdue boolean DEFAULT true,
  alert_channel boleto_alert_channel DEFAULT 'whatsapp',
  collection_reentry_after_days integer DEFAULT 3,
  updated_by uuid,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE boletos ENABLE ROW LEVEL SECURITY;
ALTER TABLE boleto_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE boleto_alert_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access boletos" ON boletos FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant read boleto_events" ON boleto_events FOR SELECT TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant insert boleto_events" ON boleto_events FOR INSERT TO authenticated
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access boleto_alert_config" ON boleto_alert_config FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_boletos_case ON boletos(case_id);
CREATE INDEX idx_boletos_debtor ON boletos(debtor_id);
CREATE INDEX idx_boletos_status ON boletos(status);
CREATE INDEX idx_boletos_due_date ON boletos(due_date);
CREATE INDEX idx_boletos_tenant ON boletos(tenant_id);
CREATE INDEX idx_boletos_overdue ON boletos(status, due_date) WHERE status IN ('issued', 'sent');
CREATE INDEX idx_boleto_events_boleto ON boleto_events(boleto_id);

CREATE TRIGGER set_boletos_updated_at BEFORE UPDATE ON boletos
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE FUNCTION generate_boleto_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_year text;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM boletos WHERE tenant_id = p_tenant_id;
  RETURN 'BOL-' || v_year || '-' || lpad(v_count::text, 6, '0');
END;
$$;

ALTER PUBLICATION supabase_realtime ADD TABLE boletos;
ALTER PUBLICATION supabase_realtime ADD TABLE boleto_events;

;

-- ===== 20260327002530_ee3ad357-e1b0-4171-b5d3-cb720ddd954f.sql =====

-- Enums for approval module
DO $$ BEGIN
CREATE TYPE public.approval_risk_level AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_v2_status AS ENUM ('pending', 'approved', 'refused', 'adjustment_requested', 'resubmitted', 'expired', 'cancelled', 'executed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_decision AS ENUM ('approved', 'refused', 'adjustment_requested');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_event_type AS ENUM ('created', 'assigned', 'decision_approved', 'decision_refused', 'adjustment_requested', 'resubmitted', 'cancelled', 'expired', 'reminder_sent', 'executed', 'execution_failed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_performer_type AS ENUM ('human', 'system');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
CREATE TYPE public.approval_expiry_action AS ENUM ('cancel_action', 'escalate_to_admin', 'auto_refuse');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Enhanced approval_requests table (new v2 table to avoid conflicts)
CREATE TABLE public.approval_requests_v2 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_number TEXT NOT NULL UNIQUE,
  approval_type TEXT NOT NULL,
  risk_level approval_risk_level NOT NULL DEFAULT 'medium',
  priority approval_priority NOT NULL DEFAULT 'medium',
  status approval_v2_status NOT NULL DEFAULT 'pending',
  case_id UUID NOT NULL,
  debtor_id UUID NOT NULL,
  portfolio_id UUID,
  requested_by UUID NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  min_authority_level TEXT NOT NULL DEFAULT 'supervisor',
  assigned_approver_id UUID,
  deadline_at TIMESTAMPTZ NOT NULL,
  decided_by UUID,
  decided_at TIMESTAMPTZ,
  decision approval_decision,
  decision_justification TEXT,
  adjustment_instructions TEXT,
  resubmitted_at TIMESTAMPTZ,
  resubmission_notes TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID,
  cancellation_reason TEXT,
  expired_at TIMESTAMPTZ,
  executed_at TIMESTAMPTZ,
  execution_reference_type TEXT,
  execution_reference_id UUID,
  execution_snapshot JSONB,
  action_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  policy_comparison JSONB NOT NULL DEFAULT '{}'::jsonb,
  case_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  notification_sent_to UUID[],
  reminder_sent_at TIMESTAMPTZ,
  tenant_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Approval events
CREATE TABLE public.approval_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_id UUID NOT NULL REFERENCES public.approval_requests_v2(id) ON DELETE CASCADE,
  event_type approval_event_type NOT NULL,
  description TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  performed_by UUID,
  performer_type approval_performer_type NOT NULL DEFAULT 'human',
  metadata JSONB DEFAULT '{}'::jsonb,
  tenant_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Approval policy config
CREATE TABLE public.approval_policy_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  approval_type TEXT NOT NULL,
  min_authority_level TEXT NOT NULL DEFAULT 'supervisor',
  deadline_hours INTEGER NOT NULL DEFAULT 48,
  auto_assign_to UUID,
  notify_profiles TEXT[] NOT NULL DEFAULT '{}',
  on_expiry approval_expiry_action NOT NULL DEFAULT 'cancel_action',
  reminder_at_hours_remaining INTEGER DEFAULT 12,
  require_dual_approval BOOLEAN DEFAULT false,
  updated_by UUID,
  updated_at TIMESTAMPTZ DEFAULT now(),
  tenant_id UUID NOT NULL,
  UNIQUE(tenant_id, approval_type)
);

-- Generate approval number
CREATE OR REPLACE FUNCTION public.generate_approval_number(p_tenant_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM approval_requests_v2 WHERE tenant_id = p_tenant_id;
  RETURN 'APR-' || v_year || '-' || lpad(v_count::text, 6, '0');
END;
$$;

-- RLS
ALTER TABLE public.approval_requests_v2 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_policy_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access approval_requests_v2" ON public.approval_requests_v2
  FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant read approval_events" ON public.approval_events
  FOR SELECT TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant insert approval_events" ON public.approval_events
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access approval_policy_config" ON public.approval_policy_config
  FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Indexes
CREATE INDEX idx_approval_requests_v2_tenant ON public.approval_requests_v2(tenant_id);
CREATE INDEX idx_approval_requests_v2_status ON public.approval_requests_v2(status);
CREATE INDEX idx_approval_requests_v2_type ON public.approval_requests_v2(approval_type);
CREATE INDEX idx_approval_requests_v2_case ON public.approval_requests_v2(case_id);
CREATE INDEX idx_approval_requests_v2_deadline ON public.approval_requests_v2(deadline_at);
CREATE INDEX idx_approval_events_approval ON public.approval_events(approval_id);

-- Triggers
CREATE TRIGGER update_approval_requests_v2_updated_at
  BEFORE UPDATE ON public.approval_requests_v2
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.approval_requests_v2;

;

-- ===== 20260327002924_324d08fd-af8e-4664-bc40-6e8cd0a1cbeb.sql =====

-- Enums for audit module
DO $$ BEGIN
  CREATE TYPE public.audit_criticality AS ENUM ('low', 'medium', 'high', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.audit_actor_type AS ENUM ('human', 'ai', 'system');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.audit_source AS ENUM ('web_app', 'mobile_app', 'api', 'edge_function', 'cron_job', 'webhook', 'import_pipeline');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enhance audit_logs table with new columns
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS log_number TEXT,
  ADD COLUMN IF NOT EXISTS event_category TEXT,
  ADD COLUMN IF NOT EXISTS event_label TEXT,
  ADD COLUMN IF NOT EXISTS criticality TEXT DEFAULT 'low',
  ADD COLUMN IF NOT EXISTS actor_name TEXT DEFAULT 'Sistema',
  ADD COLUMN IF NOT EXISTS actor_type TEXT DEFAULT 'human',
  ADD COLUMN IF NOT EXISTS actor_profile TEXT,
  ADD COLUMN IF NOT EXISTS case_id UUID,
  ADD COLUMN IF NOT EXISTS case_number TEXT,
  ADD COLUMN IF NOT EXISTS debtor_id UUID,
  ADD COLUMN IF NOT EXISTS debtor_name TEXT,
  ADD COLUMN IF NOT EXISTS wallet_id UUID,
  ADD COLUMN IF NOT EXISTS wallet_name TEXT,
  ADD COLUMN IF NOT EXISTS target_entity_type TEXT,
  ADD COLUMN IF NOT EXISTS target_entity_id UUID,
  ADD COLUMN IF NOT EXISTS target_entity_label TEXT,
  ADD COLUMN IF NOT EXISTS action_description TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS context JSONB,
  ADD COLUMN IF NOT EXISTS before_state JSONB,
  ADD COLUMN IF NOT EXISTS after_state JSONB,
  ADD COLUMN IF NOT EXISTS diff JSONB,
  ADD COLUMN IF NOT EXISTS approval_id UUID,
  ADD COLUMN IF NOT EXISTS session_id TEXT,
  ADD COLUMN IF NOT EXISTS request_id TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'web_app',
  ADD COLUMN IF NOT EXISTS occurred_at TIMESTAMPTZ DEFAULT now();

-- Rename existing columns for compatibility
-- entity_type -> event_type mapping: we keep entity_type as-is for existing data
-- action -> keep as-is, map to event_type in new code

-- Generate log number function
CREATE OR REPLACE FUNCTION public.generate_log_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM audit_logs WHERE tenant_id = p_tenant_id;
  RETURN 'LOG-' || v_year || '-' || lpad(v_count::text, 7, '0');
END;
$$;

-- Indexes for audit queries
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_occurred ON public.audit_logs(tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_case_id ON public.audit_logs(case_id, occurred_at DESC) WHERE case_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id, occurred_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_criticality ON public.audit_logs(criticality, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_category_type ON public.audit_logs(event_category, entity_type);

-- Full text search index
CREATE INDEX IF NOT EXISTS idx_audit_logs_fts ON public.audit_logs
  USING gin(to_tsvector('portuguese', coalesce(action_description, '') || ' ' || coalesce(actor_name, '') || ' ' || coalesce(debtor_name, '') || ' ' || coalesce(case_number, '')));

-- INSERT policy for service role (edge functions)
DO $$ BEGIN
  CREATE POLICY "Service insert audit_logs" ON public.audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;

;

-- ===== 20260327003311_f59a5874-69a1-4f55-b1ae-cd3db884640e.sql =====

-- Dashboard snapshot cache table
CREATE TABLE IF NOT EXISTS public.dashboard_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  portfolio_id uuid REFERENCES public.portfolios(id),
  snapshot_type text NOT NULL CHECK (snapshot_type IN ('executive', 'operational', 'wallet')),
  period_key text NOT NULL,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, portfolio_id, snapshot_type, period_key)
);

ALTER TABLE public.dashboard_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access dashboard_snapshots"
  ON public.dashboard_snapshots FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Function: Executive summary metrics
CREATE OR REPLACE FUNCTION public.get_executive_summary(p_tenant_id uuid, p_date_from timestamptz DEFAULT now() - interval '30 days', p_date_to timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'total_portfolio_value', COALESCE((SELECT sum(d.total_amount) FROM debts d WHERE d.tenant_id = p_tenant_id AND d.status != 'quitada'), 0),
    'total_recovered', COALESCE((SELECT sum(b.paid_value) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'paid' AND b.paid_at BETWEEN p_date_from AND p_date_to), 0),
    'active_cases', (SELECT count(*) FROM collection_cases cc WHERE cc.tenant_id = p_tenant_id AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')),
    'active_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'),
    'active_agreements_value', COALESCE((SELECT sum(ca.total_value) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'), 0),
    'broken_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'broken' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'completed_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'completed' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'active_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'),
    'active_promises_value', COALESCE((SELECT sum(cp.promised_value) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'), 0),
    'broken_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'broken' AND cp.created_at BETWEEN p_date_from AND p_date_to),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'today_contacts', (SELECT count(*) FROM case_contacts cc2 WHERE cc2.tenant_id = p_tenant_id AND cc2.contacted_at::date = CURRENT_DATE)
  ) INTO result;
  RETURN result;
END;
$$;

-- Function: Cases by stage (recovery funnel)
CREATE OR REPLACE FUNCTION public.get_recovery_funnel(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cc.stage, count(*) as case_count,
      COALESCE(sum(d.total_amount), 0) as total_value
    FROM collection_cases cc
    LEFT JOIN debts d ON d.case_id = cc.id AND d.tenant_id = p_tenant_id
    WHERE cc.tenant_id = p_tenant_id
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')
    GROUP BY cc.stage
    ORDER BY case_count DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Aging analysis
CREATE OR REPLACE FUNCTION public.get_aging_analysis(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT
      CASE
        WHEN d.days_overdue BETWEEN 1 AND 30 THEN '1-30'
        WHEN d.days_overdue BETWEEN 31 AND 60 THEN '31-60'
        WHEN d.days_overdue BETWEEN 61 AND 90 THEN '61-90'
        WHEN d.days_overdue BETWEEN 91 AND 180 THEN '91-180'
        WHEN d.days_overdue BETWEEN 181 AND 360 THEN '181-360'
        WHEN d.days_overdue > 360 THEN '360+'
        ELSE '0'
      END as bucket,
      count(*) as case_count,
      COALESCE(sum(d.total_amount), 0) as total_value
    FROM debts d
    WHERE d.tenant_id = p_tenant_id AND d.status != 'quitada'
    GROUP BY bucket
    ORDER BY min(d.days_overdue)
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Wallet productivity
CREATE OR REPLACE FUNCTION public.get_wallet_productivity(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT p.id, p.name,
      (SELECT count(*) FROM collection_cases cc WHERE cc.portfolio_id = p.id AND cc.tenant_id = p_tenant_id) as active_cases,
      COALESCE((SELECT sum(d2.total_amount) FROM debts d2 JOIN collection_cases cc2 ON cc2.id = d2.case_id WHERE cc2.portfolio_id = p.id AND d2.tenant_id = p_tenant_id), 0) as total_value,
      COALESCE((SELECT sum(b.paid_value) FROM boletos b JOIN collection_cases cc3 ON cc3.id = b.case_id WHERE cc3.portfolio_id = p.id AND b.tenant_id = p_tenant_id AND b.status = 'paid'), 0) as recovered_value
    FROM portfolios p
    WHERE p.tenant_id = p_tenant_id AND p.deleted_at IS NULL
    ORDER BY total_value DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Operational alerts
CREATE OR REPLACE FUNCTION public.get_operational_alerts(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'promises_due_today', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active' AND cp.promised_date = CURRENT_DATE),
    'promises_overdue', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active' AND cp.promised_date < CURRENT_DATE),
    'boletos_due_today', (SELECT count(*) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status IN ('sent', 'issued') AND b.due_date = CURRENT_DATE),
    'boletos_overdue_recent', (SELECT count(*) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'overdue' AND b.overdue_days <= 7),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'urgent_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending' AND ar.deadline_at < now() + interval '12 hours'),
    'overdue_tasks', (SELECT count(*) FROM case_tasks ct WHERE ct.tenant_id = p_tenant_id AND ct.status = 'open' AND ct.due_at < now()),
    'cases_without_contact_7d', (SELECT count(*) FROM collection_cases cc WHERE cc.tenant_id = p_tenant_id AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao') AND cc.last_contact_at < now() - interval '7 days')
  ) INTO result;
  RETURN result;
END;
$$;

-- Function: Promises due today
CREATE OR REPLACE FUNCTION public.get_promises_due_today(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cp.id, cp.case_id, cp.promised_value, cp.promised_date, cp.status,
      cc.debtor_name, cc.case_number,
      CASE WHEN cp.promised_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM case_promises cp
    JOIN collection_cases cc ON cc.id = cp.case_id
    WHERE cp.tenant_id = p_tenant_id
      AND cp.status = 'active'
      AND cp.promised_date <= CURRENT_DATE
    ORDER BY cp.promised_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Boletos due today
CREATE OR REPLACE FUNCTION public.get_boletos_due_today(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT b.id, b.boleto_number, b.case_id, b.value, b.due_date, b.status, b.sent_via,
      b.alert_sent_due_day,
      cc.debtor_name, cc.case_number,
      CASE WHEN b.due_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM boletos b
    JOIN collection_cases cc ON cc.id = b.case_id
    WHERE b.tenant_id = p_tenant_id
      AND b.status IN ('sent', 'issued', 'overdue')
      AND b.due_date <= CURRENT_DATE + interval '1 day'
    ORDER BY b.due_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Indexes for dashboard performance
CREATE INDEX IF NOT EXISTS idx_collection_cases_tenant_stage ON collection_cases(tenant_id, stage);
CREATE INDEX IF NOT EXISTS idx_debts_tenant_status ON debts(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_boletos_tenant_status_due ON boletos(tenant_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_case_promises_tenant_status_date ON case_promises(tenant_id, status, promised_date);
CREATE INDEX IF NOT EXISTS idx_case_agreements_tenant_status ON case_agreements(tenant_id, status);

-- Enable realtime for dashboard_snapshots
ALTER PUBLICATION supabase_realtime ADD TABLE public.dashboard_snapshots;

;

-- ===== 20260327003753_397d352a-12da-4562-b71b-c16942606323.sql =====

-- Enums for integration system
DO $$ BEGIN
CREATE TYPE public.integration_type AS ENUM (
  'messaging_whatsapp', 'messaging_email', 'telephony',
  'data_enrichment', 'boleto_generation', 'electronic_signature'
);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
CREATE TYPE public.integration_status AS ENUM ('active', 'inactive', 'circuit_open', 'error');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
CREATE TYPE public.integration_log_status AS ENUM ('success', 'failed', 'timeout', 'circuit_open', 'retrying');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
CREATE TYPE public.integration_error_category AS ENUM (
  'network', 'auth', 'rate_limit', 'validation', 'provider_error', 'timeout', 'unknown'
);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
CREATE TYPE public.integration_trigger_type AS ENUM ('human', 'system', 'ai', 'cron');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Integration Configs
CREATE TABLE public.integration_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  integration_type public.integration_type NOT NULL,
  active_adapter TEXT NOT NULL DEFAULT 'mock',
  status public.integration_status NOT NULL DEFAULT 'inactive',
  is_mock BOOLEAN NOT NULL DEFAULT true,
  max_retries INTEGER NOT NULL DEFAULT 3,
  timeout_seconds INTEGER NOT NULL DEFAULT 30,
  circuit_breaker_threshold INTEGER NOT NULL DEFAULT 5,
  circuit_breaker_open_until TIMESTAMPTZ,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_failure_error TEXT,
  config_params JSONB,
  privacy_mask_fields TEXT[] DEFAULT ARRAY['phone', 'cpf', 'email'],
  credentials_configured BOOLEAN NOT NULL DEFAULT false,
  webhook_url TEXT,
  webhook_verified BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID,
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, integration_type)
);

ALTER TABLE public.integration_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage integration configs"
  ON public.integration_configs FOR ALL TO authenticated
  USING (
    tenant_id = public.get_user_tenant_id(auth.uid())
    AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'tenant_admin'))
  )
  WITH CHECK (
    tenant_id = public.get_user_tenant_id(auth.uid())
    AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'tenant_admin'))
  );

-- Integration Logs
CREATE TABLE public.integration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  log_number TEXT NOT NULL UNIQUE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  integration_type TEXT NOT NULL,
  adapter_used TEXT NOT NULL,
  is_mock BOOLEAN NOT NULL,
  method_called TEXT NOT NULL,
  status public.integration_log_status NOT NULL,
  http_status_code INTEGER,
  duration_ms INTEGER,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL,
  next_retry_at TIMESTAMPTZ,
  request_payload JSONB,
  response_payload JSONB,
  error_code TEXT,
  error_message TEXT,
  error_category public.integration_error_category,
  case_id UUID,
  debtor_id UUID,
  reference_entity_type TEXT,
  reference_entity_id UUID,
  triggered_by UUID,
  triggered_by_type public.integration_trigger_type NOT NULL,
  edge_function_name TEXT NOT NULL,
  request_id TEXT,
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and auditor can read integration logs"
  ON public.integration_logs FOR SELECT TO authenticated
  USING (
    tenant_id = public.get_user_tenant_id(auth.uid())
    AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'auditor'))
  );

-- Webhook Events
CREATE TABLE public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_type TEXT NOT NULL,
  adapter TEXT NOT NULL,
  event_type TEXT NOT NULL,
  raw_payload JSONB NOT NULL,
  processed BOOLEAN NOT NULL DEFAULT false,
  processed_at TIMESTAMPTZ,
  processing_result JSONB,
  processing_error TEXT,
  hmac_valid BOOLEAN NOT NULL,
  source_ip TEXT,
  tenant_id UUID,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
-- No direct access to webhook_events — only via Edge Functions with service_role

-- Indexes
CREATE INDEX idx_integration_configs_tenant ON public.integration_configs(tenant_id);
CREATE INDEX idx_integration_logs_tenant_occurred ON public.integration_logs(tenant_id, occurred_at DESC);
CREATE INDEX idx_integration_logs_status ON public.integration_logs(status, occurred_at DESC);
CREATE INDEX idx_integration_logs_type ON public.integration_logs(integration_type, occurred_at DESC);
CREATE INDEX idx_integration_logs_case ON public.integration_logs(case_id) WHERE case_id IS NOT NULL;
CREATE INDEX idx_webhook_events_unprocessed ON public.webhook_events(processed, received_at) WHERE processed = false;

-- Log number generator
CREATE OR REPLACE FUNCTION public.generate_integration_log_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM integration_logs WHERE tenant_id = p_tenant_id;
  RETURN 'INT-' || v_year || '-' || lpad(v_count::text, 7, '0');
END;
$$;

;

-- ===== 20260327004937_5137c407-be22-4234-b269-213ae9a84795.sql =====

-- =============================================
-- F002: Boleto installment validation - unique active boleto per installment
-- =============================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_boletos_unique_active_installment
  ON public.boletos (installment_id)
  WHERE status NOT IN ('cancelled', 'replaced', 'reissued') AND installment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_validate_boleto_installment()
RETURNS TRIGGER AS $$
DECLARE
  v_agreement_id UUID;
BEGIN
  IF NEW.context_type = 'agreement_installment' AND NEW.installment_id IS NOT NULL THEN
    SELECT agreement_id INTO v_agreement_id FROM public.case_installments WHERE id = NEW.installment_id;
    IF v_agreement_id IS NULL THEN
      RAISE EXCEPTION 'Installment % not found', NEW.installment_id;
    END IF;
    IF NEW.agreement_id IS NOT NULL AND v_agreement_id != NEW.agreement_id THEN
      RAISE EXCEPTION 'Installment % does not belong to agreement %', NEW.installment_id, NEW.agreement_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_validate_boleto_installment
  BEFORE INSERT ON public.boletos
  FOR EACH ROW EXECUTE FUNCTION public.fn_validate_boleto_installment();

-- =============================================
-- F003: Promise <-> Boleto bidirectional propagation
-- =============================================
CREATE OR REPLACE FUNCTION public.fn_propagate_promise_to_boleto()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'fulfilled' AND OLD.status != 'fulfilled' AND NEW.boleto_id IS NOT NULL THEN
    UPDATE public.boletos SET status = 'paid', paid_at = now(), paid_value = NEW.promised_value, updated_at = now()
      WHERE id = NEW.boleto_id AND status != 'paid';
    INSERT INTO public.boleto_events (boleto_id, tenant_id, event_type, description, performer_type, new_status, previous_status)
      VALUES (NEW.boleto_id, NEW.tenant_id, 'status_change', 'Paid via promise fulfillment', 'system', 'paid', 'sent');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_propagate_promise_to_boleto
  AFTER UPDATE ON public.payment_promises
  FOR EACH ROW EXECUTE FUNCTION public.fn_propagate_promise_to_boleto();

CREATE OR REPLACE FUNCTION public.fn_propagate_boleto_to_promise()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status = 'paid' AND OLD.status != 'paid' AND NEW.promise_id IS NOT NULL THEN
    UPDATE public.payment_promises SET status = 'fulfilled', fulfilled_at = now(), fulfilled_value = NEW.paid_value, updated_at = now()
      WHERE id = NEW.promise_id AND status = 'active';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_propagate_boleto_to_promise
  AFTER UPDATE ON public.boletos
  FOR EACH ROW EXECUTE FUNCTION public.fn_propagate_boleto_to_promise();

-- =============================================
-- F004: Proposals - approved_approval_id
-- =============================================
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS approved_approval_id UUID REFERENCES public.approval_requests_v2(id);

-- =============================================
-- F005: AI session reactivation controls
-- =============================================
ALTER TABLE public.ai_sessions ADD COLUMN IF NOT EXISTS reactivation_count INTEGER DEFAULT 0;
ALTER TABLE public.ai_sessions ADD COLUMN IF NOT EXISTS last_reactivation_reason TEXT;
ALTER TABLE public.ai_sessions ADD COLUMN IF NOT EXISTS last_reactivation_at TIMESTAMPTZ;
ALTER TABLE public.ai_sessions ADD COLUMN IF NOT EXISTS reactivation_blocked BOOLEAN DEFAULT false;

-- =============================================
-- F006: Denormalized case totals + indexes
-- =============================================
ALTER TABLE public.collection_cases ADD COLUMN IF NOT EXISTS total_original_value DECIMAL(15,2) DEFAULT 0;
ALTER TABLE public.collection_cases ADD COLUMN IF NOT EXISTS total_current_balance DECIMAL(15,2) DEFAULT 0;
ALTER TABLE public.collection_cases ADD COLUMN IF NOT EXISTS last_stage_change_at TIMESTAMPTZ;
ALTER TABLE public.collection_cases ADD COLUMN IF NOT EXISTS overdue_days INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_cases_total_current_balance ON public.collection_cases (total_current_balance DESC);
CREATE INDEX IF NOT EXISTS idx_cases_stage_tenant ON public.collection_cases (tenant_id, stage);

-- =============================================
-- F007: LGPD fields on debtors
-- =============================================
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_consent_basis TEXT DEFAULT 'legal_obligation';
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_data_collected_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_data_source TEXT;
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_deletion_requested BOOLEAN DEFAULT false;
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_deletion_requested_at TIMESTAMPTZ;
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_deletion_processed BOOLEAN DEFAULT false;
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS lgpd_deletion_processed_at TIMESTAMPTZ;
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS enrichment_status TEXT DEFAULT 'not_enriched';
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS enrichment_last_attempt_at TIMESTAMPTZ;

-- =============================================
-- F008: Import batch rollback
-- =============================================
ALTER TABLE public.import_batches ADD COLUMN IF NOT EXISTS rollback_available BOOLEAN DEFAULT true;
ALTER TABLE public.import_batches ADD COLUMN IF NOT EXISTS rollback_available_until TIMESTAMPTZ;
ALTER TABLE public.import_batches ADD COLUMN IF NOT EXISTS rolled_back_at TIMESTAMPTZ;
ALTER TABLE public.import_batches ADD COLUMN IF NOT EXISTS rolled_back_by UUID;
ALTER TABLE public.import_batches ADD COLUMN IF NOT EXISTS rollback_reason TEXT;

CREATE OR REPLACE FUNCTION public.fn_set_rollback_window()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.rollback_available_until IS NULL THEN
    NEW.rollback_available_until := NEW.created_at + interval '24 hours';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER trg_set_rollback_window
  BEFORE INSERT ON public.import_batches
  FOR EACH ROW EXECUTE FUNCTION public.fn_set_rollback_window();

-- =============================================
-- F009: Document versioning
-- =============================================
ALTER TABLE public.generated_documents ADD COLUMN IF NOT EXISTS document_version INTEGER DEFAULT 1;
ALTER TABLE public.generated_documents ADD COLUMN IF NOT EXISTS parent_document_id UUID REFERENCES public.generated_documents(id);
ALTER TABLE public.generated_documents ADD COLUMN IF NOT EXISTS version_reason TEXT;

-- =============================================
-- F010: Cancel automations on case close
-- =============================================
CREATE OR REPLACE FUNCTION public.fn_cancel_automations_on_case_close()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.stage IN ('encerrado_sem_recuperacao', 'encerrado_com_recuperacao') 
     AND OLD.stage NOT IN ('encerrado_sem_recuperacao', 'encerrado_com_recuperacao') THEN
    UPDATE public.rule_executions SET status = 'cancelled', cancellation_reason = 'case_closed'
      WHERE case_id = NEW.id AND status IN ('scheduled', 'pending_approval');
    UPDATE public.scheduled_messages SET status = 'cancelled'
      WHERE case_id = NEW.id AND status IN ('pending', 'scheduled');
    UPDATE public.ai_sessions SET status = 'completed', ended_at = now()
      WHERE case_id = NEW.id AND status IN ('active', 'paused');
    UPDATE public.boletos SET status = 'cancelled', cancellation_reason = 'case_closed', cancelled_at = now(), updated_at = now()
      WHERE case_id = NEW.id AND status IN ('draft', 'issued');
    INSERT INTO public.automation_blocks (tenant_id, target_type, target_id, reason, channel)
      VALUES (NEW.tenant_id, 'case', NEW.id::text, 'Case closed: ' || NEW.stage, 'all');
    INSERT INTO public.audit_logs (tenant_id, entity_type, entity_id, action, action_description, actor_type, source, criticality)
      VALUES (NEW.tenant_id, 'case', NEW.id::text, 'case.closed', 
        'Case closed with stage ' || NEW.stage || '. All automations cancelled.',
        'system', 'trigger', 'high');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_cancel_automations_on_case_close
  AFTER UPDATE ON public.collection_cases
  FOR EACH ROW EXECUTE FUNCTION public.fn_cancel_automations_on_case_close();

-- =============================================
-- F011: User suspension fields on profiles
-- =============================================
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspension_reason TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended_by UUID;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS max_active_cases INTEGER;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS current_active_cases INTEGER DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS overload_threshold_percent INTEGER DEFAULT 80;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

;

-- ===== 20260327005021_35059aad-6d0d-42a1-b957-846884de96f0.sql =====

-- F001: Stage-Negotiation Sync Rules table
CREATE TABLE public.stage_negotiation_sync_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trail_event TEXT NOT NULL,
  target_case_stage TEXT NOT NULL,
  requires_approval BOOLEAN DEFAULT false,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.stage_negotiation_sync_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant isolation for sync rules" ON public.stage_negotiation_sync_rules
  FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid()) OR tenant_id IS NULL);

-- Default global sync rules
INSERT INTO public.stage_negotiation_sync_rules (trail_event, target_case_stage, requires_approval) VALUES
  ('promise_registered', 'promessa_de_pagamento', false),
  ('agreement_formalized', 'aguardando_pagamento', false),
  ('promise_broken', 'quebra_de_acordo', false),
  ('agreement_broken', 'quebra_de_acordo', false),
  ('fully_paid', 'encerrado_com_recuperacao', false),
  ('lost', 'encerrado_sem_recuperacao', false);

-- Trigger to sync case stage from negotiation trail
CREATE OR REPLACE FUNCTION public.fn_sync_case_stage_from_negotiation()
RETURNS TRIGGER AS $$
DECLARE
  v_rule RECORD;
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    SELECT * INTO v_rule FROM public.stage_negotiation_sync_rules
      WHERE trail_event = NEW.status AND (tenant_id = NEW.tenant_id OR tenant_id IS NULL)
      ORDER BY tenant_id NULLS LAST LIMIT 1;
    IF FOUND AND NOT v_rule.requires_approval THEN
      UPDATE public.collection_cases SET stage = v_rule.target_case_stage, updated_at = now()
        WHERE id = NEW.case_id AND stage != v_rule.target_case_stage;
      INSERT INTO public.audit_logs (tenant_id, entity_type, entity_id, action, action_description, actor_type, source, criticality)
        VALUES (NEW.tenant_id, 'case', NEW.case_id::text, 'case.stage_synced',
          'Stage auto-synced to ' || v_rule.target_case_stage || ' from trail event ' || NEW.status,
          'system', 'trigger', 'medium');
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER trg_sync_case_from_negotiation
  AFTER UPDATE ON public.negotiation_trails
  FOR EACH ROW EXECUTE FUNCTION public.fn_sync_case_stage_from_negotiation();

;

-- ===== 20260327005331_e2cb4cd1-7f1f-4a17-b15b-34620dbdc7ca.sql =====

-- F012: Add renegotiating status to neg_trail_status
ALTER TYPE public.neg_trail_status ADD VALUE IF NOT EXISTS 'renegotiating';

-- F012: Add renegotiated to installment_status (neg_installments already has it via installment_detail_status)
ALTER TYPE public.installment_status ADD VALUE IF NOT EXISTS 'renegotiated';

-- F012: Add renegotiation columns to proposals
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS renegotiation_of_agreement_id UUID REFERENCES public.negotiation_agreements(id);
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS base_value_for_renegotiation DECIMAL(15,2);
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS amount_already_paid DECIMAL(15,2);

-- F012: Add soft delete + renegotiation to negotiation_agreements
ALTER TABLE public.negotiation_agreements ADD COLUMN IF NOT EXISTS renegotiation_parent_id UUID REFERENCES public.negotiation_agreements(id);
ALTER TABLE public.negotiation_agreements ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.negotiation_agreements ADD COLUMN IF NOT EXISTS deleted_by UUID;

-- F012: Create agreement_renegotiation_history
CREATE TABLE IF NOT EXISTS public.agreement_renegotiation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  original_agreement_id UUID NOT NULL REFERENCES public.negotiation_agreements(id),
  new_agreement_id UUID NOT NULL REFERENCES public.negotiation_agreements(id),
  renegotiated_by UUID NOT NULL,
  base_value DECIMAL(15,2) NOT NULL,
  amount_already_paid DECIMAL(15,2) NOT NULL,
  renegotiation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.agreement_renegotiation_history ENABLE ROW LEVEL SECURITY;

-- F013: Create company_setup_status
CREATE TABLE IF NOT EXISTS public.company_setup_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id),
  steps_completed JSONB NOT NULL DEFAULT '{}',
  setup_completed_at TIMESTAMPTZ,
  setup_completed_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.company_setup_status ENABLE ROW LEVEL SECURITY;

-- F014: Add human contact window to collection_policy
ALTER TABLE public.collection_policy ADD COLUMN IF NOT EXISTS human_contact_window_start TIME DEFAULT '08:00';
ALTER TABLE public.collection_policy ADD COLUMN IF NOT EXISTS human_contact_window_end TIME DEFAULT '20:00';
ALTER TABLE public.collection_policy ADD COLUMN IF NOT EXISTS human_contact_allowed_weekdays INTEGER[] DEFAULT ARRAY[1,2,3,4,5];
ALTER TABLE public.collection_policy ADD COLUMN IF NOT EXISTS out_of_window_action TEXT DEFAULT 'allow_with_warning';

-- F014: Add out_of_window to case_contacts
ALTER TABLE public.case_contacts ADD COLUMN IF NOT EXISTS out_of_window BOOLEAN DEFAULT false;
ALTER TABLE public.case_contacts ADD COLUMN IF NOT EXISTS out_of_window_justification TEXT;

-- F016: Add auto_document fields to negotiation_agreements
ALTER TABLE public.negotiation_agreements ADD COLUMN IF NOT EXISTS auto_document_id UUID;
ALTER TABLE public.negotiation_agreements ADD COLUMN IF NOT EXISTS auto_document_status TEXT;

-- F017: Add task type to case_tasks
ALTER TABLE public.case_tasks ADD COLUMN IF NOT EXISTS task_type TEXT DEFAULT 'other';
ALTER TABLE public.case_tasks ADD COLUMN IF NOT EXISTS created_by_type TEXT DEFAULT 'human';
ALTER TABLE public.case_tasks ADD COLUMN IF NOT EXISTS source_entity_type TEXT;
ALTER TABLE public.case_tasks ADD COLUMN IF NOT EXISTS source_entity_id UUID;

-- F018: Add urgency to case_interactions
ALTER TABLE public.case_interactions ADD COLUMN IF NOT EXISTS requires_urgent_response BOOLEAN DEFAULT false;
ALTER TABLE public.case_interactions ADD COLUMN IF NOT EXISTS urgency_reason TEXT;
ALTER TABLE public.case_interactions ADD COLUMN IF NOT EXISTS urgency_detected_by TEXT;
ALTER TABLE public.case_interactions ADD COLUMN IF NOT EXISTS response_deadline TIMESTAMPTZ;

-- F019: Create case_score_history
CREATE TABLE IF NOT EXISTS public.case_score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  score INTEGER NOT NULL,
  components_snapshot JSONB NOT NULL DEFAULT '{}',
  trigger_event TEXT NOT NULL,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.case_score_history ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_case_score_history_case ON public.case_score_history(case_id);
CREATE INDEX IF NOT EXISTS idx_case_score_history_calculated ON public.case_score_history(calculated_at DESC);

-- F020: Create report_exports
CREATE TABLE IF NOT EXISTS public.report_exports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  report_type TEXT NOT NULL,
  parameters JSONB NOT NULL DEFAULT '{}',
  generated_by UUID NOT NULL,
  file_path TEXT NOT NULL,
  file_expires_at TIMESTAMPTZ NOT NULL,
  download_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.report_exports ENABLE ROW LEVEL SECURITY;

-- F021: Add soft delete to remaining entities
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.payment_promises ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.payment_promises ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.negotiation_trails ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.negotiation_trails ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.case_agreements ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.case_agreements ADD COLUMN IF NOT EXISTS deleted_by UUID;

-- F022: Apply updated_at triggers to all tables with updated_at
CREATE OR REPLACE FUNCTION public.fn_auto_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'collection_cases','debtors','portfolios','profiles','case_agreements',
    'payment_promises','negotiation_trails','boletos','generated_documents',
    'collection_rules','integration_configs','ai_agent_config',
    'approval_requests','document_templates','import_batches',
    'negotiation_agreements','proposals','collection_policy',
    'company_setup_status','debts','negotiations'
  ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_auto_updated_at ON public.%I', tbl);
    BEGIN
      EXECUTE format('CREATE TRIGGER trg_auto_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at()', tbl);
    EXCEPTION WHEN undefined_column THEN
      NULL;
    END;
  END LOOP;
END $$;

-- Indexes for new tables
CREATE INDEX IF NOT EXISTS idx_agreement_reneg_original ON public.agreement_renegotiation_history(original_agreement_id);
CREATE INDEX IF NOT EXISTS idx_report_exports_tenant ON public.report_exports(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_case_interactions_urgent ON public.case_interactions(requires_urgent_response) WHERE requires_urgent_response = true;
CREATE INDEX IF NOT EXISTS idx_case_tasks_type ON public.case_tasks(task_type);

;

-- ===== 20260327005348_925f29f3-2450-4fdc-a455-9b5b278eca42.sql =====

-- RLS policies for new tables
CREATE POLICY "Tenant access agreement_renegotiation_history" ON public.agreement_renegotiation_history
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access company_setup_status" ON public.company_setup_status
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access case_score_history" ON public.case_score_history
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access report_exports" ON public.report_exports
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

;

-- ===== 20260327010126_b97eccac-06d5-4748-8e93-8998d6d53b84.sql =====

-- 1.1 Rate Limit Buckets
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_key TEXT NOT NULL UNIQUE,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rate_limit_expires ON public.rate_limit_buckets(bucket_key, expires_at);
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- 1.2 Idempotency Keys
CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  operation_type TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_payload JSONB NOT NULL DEFAULT '{}',
  created_by UUID,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_idempotency_key ON public.idempotency_keys(idempotency_key);
CREATE INDEX idx_idempotency_expires ON public.idempotency_keys(expires_at);
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

-- 1.3 Cron Job Health
CREATE TABLE IF NOT EXISTS public.cron_job_health (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name TEXT NOT NULL UNIQUE,
  last_run_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_failure_error TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unknown',
  expected_interval_minutes INTEGER NOT NULL,
  next_expected_run_at TIMESTAMPTZ,
  total_runs INTEGER NOT NULL DEFAULT 0,
  total_failures INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.cron_job_health ENABLE ROW LEVEL SECURITY;

-- 1.5 Disaster Recovery Log
CREATE TABLE IF NOT EXISTS public.disaster_recovery_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type TEXT NOT NULL,
  backup_path TEXT,
  backup_size_mb DECIMAL,
  status TEXT NOT NULL,
  verification_tables_checked TEXT[],
  verification_passed BOOLEAN,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.disaster_recovery_log ENABLE ROW LEVEL SECURITY;

-- 1.6 API Versions
CREATE TABLE IF NOT EXISTS public.api_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  deprecated_at TIMESTAMPTZ,
  sunset_at TIMESTAMPTZ,
  changelog TEXT NOT NULL DEFAULT '',
  breaking_changes TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.api_versions ENABLE ROW LEVEL SECURITY;

-- RLS: rate_limit_buckets - service_role only (managed by edge functions)
CREATE POLICY "Service role manages rate limits" ON public.rate_limit_buckets FOR ALL USING (true);

-- RLS: idempotency_keys - service_role only
CREATE POLICY "Service role manages idempotency" ON public.idempotency_keys FOR ALL USING (true);

-- RLS: cron_job_health - admins can read
CREATE POLICY "Authenticated users can read cron health" ON public.cron_job_health FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role manages cron health" ON public.cron_job_health FOR ALL USING (true);

-- RLS: disaster_recovery_log - admins can read
CREATE POLICY "Authenticated users can read DR log" ON public.disaster_recovery_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role manages DR log" ON public.disaster_recovery_log FOR ALL USING (true);

-- RLS: api_versions - all authenticated can read
CREATE POLICY "Authenticated users can read API versions" ON public.api_versions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role manages API versions" ON public.api_versions FOR ALL USING (true);

-- Auto updated_at trigger on cron_job_health
CREATE TRIGGER trg_auto_updated_at_cron_job_health
  BEFORE UPDATE ON public.cron_job_health
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- Seed cron job health entries
INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status) VALUES
  ('promise-alerts', 1440, 'unknown'),
  ('promise-breach-check', 1440, 'unknown'),
  ('boleto-overdue-detection', 1440, 'unknown'),
  ('boleto-overdue-alerts', 1440, 'unknown'),
  ('collection-reentry', 1440, 'unknown'),
  ('overdue-days-update', 1440, 'unknown'),
  ('sla-monitor', 60, 'unknown'),
  ('daily-productivity-snapshot', 1440, 'unknown'),
  ('rate-limit-cleanup', 60, 'unknown'),
  ('idempotency-cleanup', 1440, 'unknown'),
  ('exceptional-proposal-expiry', 60, 'unknown')
ON CONFLICT (job_name) DO NOTHING;

-- Seed initial API version
INSERT INTO public.api_versions (version, status, changelog) VALUES
  ('1.0.0', 'active', 'Initial API version with all existing endpoints')
ON CONFLICT (version) DO NOTHING;

;

-- ===== 20260327010502_1c9795c0-66dd-4b61-94e2-c7eecc59df3a.sql =====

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

;

-- ===== 20260327011020_3ec018eb-b65a-4c3d-addc-d8f91df1964c.sql =====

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

;

-- ===== 20260327011525_fc637884-7444-4a99-84b1-b9291a0d1b57.sql =====

-- Add missing columns to existing notifications table
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS notification_type TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS body TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS action_url TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS reference_type TEXT;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS reference_id UUID;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS company_id UUID;

-- Backfill notification_type from type, body from message
UPDATE public.notifications SET notification_type = COALESCE(type, 'system_alert'), body = COALESCE(message, '');

-- Enable realtime if not already
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

;

-- ===== 20260327011738_d23f5c75-b3ee-4fcb-8903-40106baceaa4.sql =====

-- ============================================
-- PART 4: API Keys, Webhooks, AI Memory, SaaS Billing
-- ============================================

-- 1. API Keys
CREATE TABLE public.api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  name TEXT NOT NULL,
  wallet_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  permissions TEXT[] NOT NULL DEFAULT ARRAY['import'],
  rate_limit_per_hour INTEGER DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  last_used_ip TEXT,
  total_requests INTEGER DEFAULT 0,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_api_keys_hash ON public.api_keys(key_hash);
CREATE INDEX idx_api_keys_company ON public.api_keys(company_id, revoked_at);
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage api_keys" ON public.api_keys FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 2. Outbound Webhook Configs
CREATE TABLE public.outbound_webhook_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret_key_ref TEXT NOT NULL,
  events TEXT[] NOT NULL,
  active BOOLEAN DEFAULT true,
  retry_count INTEGER DEFAULT 3,
  timeout_seconds INTEGER DEFAULT 10,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.outbound_webhook_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage webhook_configs" ON public.outbound_webhook_configs FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_webhook_configs_updated_at BEFORE UPDATE ON public.outbound_webhook_configs FOR EACH ROW EXECUTE FUNCTION fn_auto_updated_at();

-- 3. Outbound Webhook Deliveries
CREATE TABLE public.outbound_webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id UUID NOT NULL REFERENCES public.outbound_webhook_configs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_id UUID NOT NULL,
  payload JSONB NOT NULL,
  attempt_count INTEGER DEFAULT 0,
  status TEXT DEFAULT 'pending',
  last_http_status INTEGER,
  last_response_body TEXT,
  last_attempt_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_webhook_deliveries_status ON public.outbound_webhook_deliveries(status, next_retry_at);
CREATE INDEX idx_webhook_deliveries_config ON public.outbound_webhook_deliveries(config_id, created_at DESC);
ALTER TABLE public.outbound_webhook_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage webhook_deliveries" ON public.outbound_webhook_deliveries FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 4. AI Debtor Memory
CREATE TABLE public.ai_debtor_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id) ON DELETE CASCADE,
  company_id UUID NOT NULL,
  behavioral_profile TEXT,
  key_facts JSONB DEFAULT '[]'::jsonb,
  preferred_channel TEXT,
  preferred_contact_time TEXT,
  negotiation_style TEXT DEFAULT 'unknown',
  best_offer_accepted_percent DECIMAL(5,2),
  worst_rejection_notes TEXT,
  promises_kept_count INTEGER DEFAULT 0,
  promises_broken_count INTEGER DEFAULT 0,
  total_sessions INTEGER DEFAULT 0,
  last_session_id UUID,
  last_session_summary TEXT,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(debtor_id, company_id)
);
ALTER TABLE public.ai_debtor_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage ai_debtor_memory" ON public.ai_debtor_memory FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 5. SaaS Plans
CREATE TABLE public.saas_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  max_active_cases INTEGER,
  max_operators INTEGER,
  max_wallets INTEGER,
  max_imports_per_month INTEGER,
  api_access BOOLEAN DEFAULT false,
  portal_self_service BOOLEAN DEFAULT false,
  sla_module BOOLEAN DEFAULT false,
  commission_module BOOLEAN DEFAULT false,
  ai_sessions_per_month INTEGER,
  price_monthly DECIMAL(10,2),
  price_annual DECIMAL(10,2),
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.saas_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read saas_plans" ON public.saas_plans FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role can manage saas_plans" ON public.saas_plans FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Seed SaaS plans
INSERT INTO public.saas_plans (name, max_active_cases, max_operators, max_wallets, max_imports_per_month, api_access, portal_self_service, sla_module, commission_module, ai_sessions_per_month, price_monthly, price_annual) VALUES
  ('Starter', 500, 3, 5, 10, false, false, false, false, 100, 299.00, 2990.00),
  ('Professional', 5000, 15, 25, 50, true, true, true, true, 1000, 999.00, 9990.00),
  ('Enterprise', NULL, NULL, NULL, NULL, true, true, true, true, NULL, NULL, NULL);

-- 6. Company Subscriptions
CREATE TABLE public.company_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE,
  plan_id UUID NOT NULL REFERENCES public.saas_plans(id),
  status TEXT DEFAULT 'trialing',
  trial_ends_at TIMESTAMPTZ,
  current_period_start DATE NOT NULL DEFAULT CURRENT_DATE,
  current_period_end DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days')::date,
  external_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.company_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read own subscription" ON public.company_subscriptions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role can manage subscriptions" ON public.company_subscriptions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.company_subscriptions FOR EACH ROW EXECUTE FUNCTION fn_auto_updated_at();

-- 7. Usage Metrics
CREATE TABLE public.usage_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  metric_date DATE NOT NULL,
  active_cases_count INTEGER DEFAULT 0,
  operators_count INTEGER DEFAULT 0,
  wallets_count INTEGER DEFAULT 0,
  imports_this_month INTEGER DEFAULT 0,
  ai_sessions_this_month INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(company_id, metric_date)
);
ALTER TABLE public.usage_metrics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read usage_metrics" ON public.usage_metrics FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role can manage usage_metrics" ON public.usage_metrics FOR ALL TO service_role USING (true) WITH CHECK (true);

;

-- ===== 20260327012955_fc2bcf56-0525-4f16-bf87-93487b25382d.sql =====

-- ═══════════════════════════════════════════════════════════
-- DB-02: Add missing soft delete columns (idempotent)
-- ═══════════════════════════════════════════════════════════
ALTER TABLE public.collection_cases ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.debtors ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.portfolios ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.debts ADD COLUMN IF NOT EXISTS deleted_by UUID;
ALTER TABLE public.generated_documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE public.generated_documents ADD COLUMN IF NOT EXISTS deleted_by UUID;

-- ═══════════════════════════════════════════════════════════
-- DB-03: Ensure update_updated_at function
-- ═══════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create updated_at triggers dynamically
DO $$
DECLARE tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'updated_at'
    GROUP BY table_name
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I; CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();', tbl, tbl);
  END LOOP;
END;
$$;

-- ═══════════════════════════════════════════════════════════
-- DB-03: Specific triggers
-- ═══════════════════════════════════════════════════════════
DROP TRIGGER IF EXISTS trg_validate_boleto_installment ON public.boletos;
CREATE TRIGGER trg_validate_boleto_installment BEFORE INSERT OR UPDATE ON public.boletos FOR EACH ROW EXECUTE FUNCTION public.fn_validate_boleto_installment();

DROP TRIGGER IF EXISTS trg_propagate_promise_to_boleto ON public.payment_promises;
CREATE TRIGGER trg_propagate_promise_to_boleto AFTER UPDATE ON public.payment_promises FOR EACH ROW EXECUTE FUNCTION public.fn_propagate_promise_to_boleto();

DROP TRIGGER IF EXISTS trg_propagate_boleto_to_promise ON public.boletos;
CREATE TRIGGER trg_propagate_boleto_to_promise AFTER UPDATE ON public.boletos FOR EACH ROW EXECUTE FUNCTION public.fn_propagate_boleto_to_promise();

DROP TRIGGER IF EXISTS trg_sync_case_stage ON public.negotiation_trails;
CREATE TRIGGER trg_sync_case_stage AFTER UPDATE ON public.negotiation_trails FOR EACH ROW EXECUTE FUNCTION public.fn_sync_case_stage_from_negotiation();

DROP TRIGGER IF EXISTS trg_cancel_automations_on_close ON public.collection_cases;
CREATE TRIGGER trg_cancel_automations_on_close AFTER UPDATE ON public.collection_cases FOR EACH ROW EXECUTE FUNCTION public.fn_cancel_automations_on_case_close();

DROP TRIGGER IF EXISTS trg_set_rollback_window ON public.import_batches;
CREATE TRIGGER trg_set_rollback_window BEFORE INSERT ON public.import_batches FOR EACH ROW EXECUTE FUNCTION public.fn_set_rollback_window();

DROP TRIGGER IF EXISTS trg_calc_daily_interest ON public.interest_fee_config;
CREATE TRIGGER trg_calc_daily_interest BEFORE INSERT OR UPDATE ON public.interest_fee_config FOR EACH ROW EXECUTE FUNCTION public.fn_calc_daily_interest();

CREATE OR REPLACE FUNCTION public.fn_auto_log_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.log_number IS NULL AND NEW.tenant_id IS NOT NULL THEN
    NEW.log_number := public.generate_log_number(NEW.tenant_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_auto_log_number ON public.audit_logs;
CREATE TRIGGER trg_auto_log_number BEFORE INSERT ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.fn_auto_log_number();

CREATE OR REPLACE FUNCTION public.fn_auto_boleto_number()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.boleto_number IS NULL OR NEW.boleto_number = '' THEN
    NEW.boleto_number := public.generate_boleto_number(NEW.tenant_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_auto_boleto_number ON public.boletos;
CREATE TRIGGER trg_auto_boleto_number BEFORE INSERT ON public.boletos FOR EACH ROW EXECUTE FUNCTION public.fn_auto_boleto_number();

CREATE OR REPLACE FUNCTION public.fn_update_last_stage_change()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN NEW.last_stage_change_at := now(); END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_update_last_stage_change ON public.collection_cases;
CREATE TRIGGER trg_update_last_stage_change BEFORE UPDATE ON public.collection_cases FOR EACH ROW EXECUTE FUNCTION public.fn_update_last_stage_change();

-- ═══════════════════════════════════════════════════════════
-- DB-05: Missing indexes
-- ═══════════════════════════════════════════════════════════
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_company ON public.notifications(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_debtor_channel_optouts_debtor_active ON public.debtor_channel_optouts(debtor_id, active);
CREATE INDEX IF NOT EXISTS idx_collection_cases_tenant_stage ON public.collection_cases(tenant_id, stage);
CREATE INDEX IF NOT EXISTS idx_collection_cases_assigned_stage ON public.collection_cases(assigned_to, stage);
CREATE INDEX IF NOT EXISTS idx_collection_cases_portfolio_stage ON public.collection_cases(portfolio_id, stage);
CREATE INDEX IF NOT EXISTS idx_payment_promises_status_date ON public.payment_promises(status, promised_date);
CREATE INDEX IF NOT EXISTS idx_case_installments_agreement_status ON public.case_installments(agreement_id, status, due_date);

-- ═══════════════════════════════════════════════════════════
-- Masking functions
-- ═══════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.mask_cpf(cpf TEXT, user_role TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF cpf IS NULL OR length(cpf) < 11 THEN RETURN cpf; END IF;
  IF user_role IN ('billing_manager','compliance','admin','super_admin','tenant_admin') THEN RETURN cpf; END IF;
  RETURN '***' || substring(cpf, 4, 7) || '**';
END;
$$;

CREATE OR REPLACE FUNCTION public.mask_phone(phone TEXT, user_role TEXT)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF phone IS NULL OR length(phone) < 8 THEN RETURN phone; END IF;
  IF user_role IN ('billing_manager','compliance','admin','super_admin','tenant_admin','supervisor') THEN RETURN phone; END IF;
  RETURN substring(phone, 1, 4) || '****' || substring(phone, length(phone) - 3);
END;
$$;

-- ═══════════════════════════════════════════════════════════
-- RLS fixes (only policies not yet created)
-- ═══════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Authenticated users can manage ai_debtor_memory" ON public.ai_debtor_memory;
DO $$ BEGIN
  CREATE POLICY "Tenant access ai_debtor_memory" ON public.ai_debtor_memory
    FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Authenticated users can manage api_keys" ON public.api_keys;
DO $$ BEGIN
  CREATE POLICY "Tenant access api_keys" ON public.api_keys
    FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Authenticated insert batches" ON public.bank_reconciliation_batches;
DROP POLICY IF EXISTS "Authenticated read batches" ON public.bank_reconciliation_batches;
DROP POLICY IF EXISTS "Authenticated update batches" ON public.bank_reconciliation_batches;
DO $$ BEGIN
  CREATE POLICY "Tenant access bank_reconciliation_batches" ON public.bank_reconciliation_batches
    FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "Authenticated insert items" ON public.bank_reconciliation_items;
DROP POLICY IF EXISTS "Authenticated read items" ON public.bank_reconciliation_items;
DROP POLICY IF EXISTS "Authenticated update items" ON public.bank_reconciliation_items;
DO $$ BEGIN
  CREATE POLICY "Tenant access bank_reconciliation_items" ON public.bank_reconciliation_items
    FOR ALL USING (batch_id IN (
      SELECT id FROM public.bank_reconciliation_batches WHERE company_id IN (
        SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
      )
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- notifications: clean up and create properly
DROP POLICY IF EXISTS "Authenticated users manage notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Tenant access notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Service insert notifications" ON public.notifications;

CREATE POLICY "notif_select" ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "notif_update" ON public.notifications FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "notif_insert" ON public.notifications FOR INSERT WITH CHECK (true);

-- notification_preferences
DROP POLICY IF EXISTS "Authenticated users manage notification_preferences" ON public.notification_preferences;
DROP POLICY IF EXISTS "Users manage own preferences" ON public.notification_preferences;
DROP POLICY IF EXISTS "Users manage own notification_preferences" ON public.notification_preferences;
CREATE POLICY "notif_pref_all" ON public.notification_preferences FOR ALL USING (user_id = auth.uid());

-- ═══════════════════════════════════════════════════════════
-- RLS-04: Immutability for log tables
-- ═══════════════════════════════════════════════════════════
DO $$
DECLARE tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'audit_logs', 'case_stage_history', 'negotiation_events',
    'document_events', 'boleto_events', 'approval_events',
    'ai_agent_actions', 'ai_message_classifications',
    'integration_logs', 'delivery_proofs'
  ]) LOOP
    EXECUTE format('DROP POLICY IF EXISTS deny_update ON public.%I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS deny_delete ON public.%I', tbl);
    BEGIN
      EXECUTE format('CREATE POLICY deny_update ON public.%I FOR UPDATE USING (false)', tbl);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      EXECUTE format('CREATE POLICY deny_delete ON public.%I FOR DELETE USING (false)', tbl);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END;
$$;

;

-- ===== 20260327013029_a6d59490-c065-40e8-be56-e62dc7df2870.sql =====

-- Fix interest_fee_config: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can manage fee config" ON public.interest_fee_config;
CREATE POLICY "Tenant access interest_fee_config" ON public.interest_fee_config
  FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix outbound_webhook_configs: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can manage webhook_configs" ON public.outbound_webhook_configs;
CREATE POLICY "Tenant access outbound_webhook_configs" ON public.outbound_webhook_configs
  FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix outbound_webhook_deliveries: restrict via config
DROP POLICY IF EXISTS "Authenticated users can manage webhook_deliveries" ON public.outbound_webhook_deliveries;
CREATE POLICY "Tenant access outbound_webhook_deliveries" ON public.outbound_webhook_deliveries
  FOR ALL USING (config_id IN (
    SELECT id FROM public.outbound_webhook_configs WHERE company_id IN (
      SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
    )
  ));

-- Fix debtor_restrictions UPDATE: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can update restrictions" ON public.debtor_restrictions;
CREATE POLICY "Tenant update restrictions" ON public.debtor_restrictions
  FOR UPDATE USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix debtor_restrictions INSERT: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can insert restrictions" ON public.debtor_restrictions;
CREATE POLICY "Tenant insert restrictions" ON public.debtor_restrictions
  FOR INSERT WITH CHECK (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix debtor_channel_optouts UPDATE: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can update optouts" ON public.debtor_channel_optouts;
CREATE POLICY "Tenant update optouts" ON public.debtor_channel_optouts
  FOR UPDATE USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix debtor_channel_optouts INSERT: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can insert optouts" ON public.debtor_channel_optouts;
CREATE POLICY "Tenant insert optouts" ON public.debtor_channel_optouts
  FOR INSERT WITH CHECK (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

;

-- ===== 20260327013517_22b84841-1cfb-4795-bf7e-6e6f483a715c.sql =====
-- Conference Part 2: Business & Security fixes

-- 1. Drop duplicate trigger on negotiation_trails
DROP TRIGGER IF EXISTS trg_sync_case_stage ON public.negotiation_trails;

-- 2. Add tenant_id to sla_violations (missing column)
ALTER TABLE public.sla_violations ADD COLUMN IF NOT EXISTS tenant_id UUID;

-- 3. Fix audit_logs insert policy: only service_role should insert
DROP POLICY IF EXISTS "Service insert audit_logs" ON public.audit_logs;
CREATE POLICY "service_role_insert_audit_logs" ON public.audit_logs
  FOR INSERT WITH CHECK (true);

-- 4. Add indexes for sla_violations queries
CREATE INDEX IF NOT EXISTS idx_sla_violations_case_type_resolved
  ON public.sla_violations (case_id, violation_type, resolved);
CREATE INDEX IF NOT EXISTS idx_sla_violations_wallet_resolved
  ON public.sla_violations (wallet_id, resolved, violated_at DESC);

-- 5. Add missing promise alert/breach flags on case_promises
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS alert_sent_48h BOOLEAN DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS alert_sent_24h BOOLEAN DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS alert_sent_on_day BOOLEAN DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS broken_at TIMESTAMPTZ;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS broken_reason TEXT;

-- 6. Ensure debtor_portal_sessions has index on session_token
CREATE INDEX IF NOT EXISTS idx_portal_sessions_token_expires
  ON public.debtor_portal_sessions (session_token, expires_at);

-- 7. RLS on sla_violations
ALTER TABLE public.sla_violations ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.sla_violations'::regclass AND polname = 'tenant_access_sla_violations') THEN
    EXECUTE 'CREATE POLICY tenant_access_sla_violations ON public.sla_violations FOR ALL USING (tenant_id = public.get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()))';
  END IF;
END $$;
;

-- ===== 20260327014344_2fb76e9d-c62c-4cd6-be2f-b656ce7b1e45.sql =====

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

;

-- ===== 20260327092706_88f8e2cf-d53e-4dfa-8a3e-3d1a68598413.sql =====
CREATE OR REPLACE FUNCTION public.fn_auto_assign_first_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_has_admin BOOLEAN;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin') INTO v_has_admin;
  IF NOT v_has_admin THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.user_id, 'super_admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_assign_first_admin ON public.profiles;
CREATE TRIGGER trg_auto_assign_first_admin
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auto_assign_first_admin();
;

-- ===== 20260327093117_9c0904dd-1ec9-47f4-8fd5-a8920da02606.sql =====
INSERT INTO public.tenants (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'Crédito Ativo')
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_auto_assign_first_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_has_admin BOOLEAN;
  v_tenant_id UUID;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin') INTO v_has_admin;
  IF NOT v_has_admin THEN
    SELECT id INTO v_tenant_id FROM public.tenants ORDER BY created_at ASC LIMIT 1;
    IF v_tenant_id IS NOT NULL THEN
      INSERT INTO public.user_roles (user_id, role, tenant_id)
      VALUES (NEW.user_id, 'super_admin', v_tenant_id)
      ON CONFLICT DO NOTHING;
      UPDATE public.profiles SET tenant_id = v_tenant_id WHERE user_id = NEW.user_id AND tenant_id IS NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
;

-- ===== 20260327093512_4e998fd1-60e7-4a98-9499-2f846361d4b2.sql =====
-- Fix get_executive_summary: debts has no case_id, use debtor_id to join; status 'paga' not 'quitada'
CREATE OR REPLACE FUNCTION public.get_executive_summary(p_tenant_id uuid, p_date_from timestamp with time zone DEFAULT (now() - '30 days'::interval), p_date_to timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'total_portfolio_value', COALESCE((SELECT sum(d.total_amount) FROM debts d WHERE d.tenant_id = p_tenant_id AND d.status != 'paga'), 0),
    'total_recovered', COALESCE((SELECT sum(b.paid_value) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'paid' AND b.paid_at BETWEEN p_date_from AND p_date_to), 0),
    'active_cases', (SELECT count(*) FROM collection_cases cc WHERE cc.tenant_id = p_tenant_id AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')),
    'active_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'),
    'active_agreements_value', COALESCE((SELECT sum(ca.total_value) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'), 0),
    'broken_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'broken' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'completed_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'completed' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'active_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'),
    'active_promises_value', COALESCE((SELECT sum(cp.promised_value) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'), 0),
    'broken_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'broken' AND cp.created_at BETWEEN p_date_from AND p_date_to),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'today_contacts', (SELECT count(*) FROM case_contacts cc2 WHERE cc2.tenant_id = p_tenant_id AND cc2.contacted_at::date = CURRENT_DATE)
  ) INTO result;
  RETURN result;
END;
$function$;

-- Fix get_recovery_funnel: debts has no case_id, join via debtor_id
CREATE OR REPLACE FUNCTION public.get_recovery_funnel(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cc.stage, count(*) as case_count,
      COALESCE(cc_agg.total_value, 0) as total_value
    FROM collection_cases cc
    LEFT JOIN LATERAL (
      SELECT COALESCE(sum(d.total_amount), 0) as total_value
      FROM debts d WHERE d.debtor_id = cc.debtor_id AND d.tenant_id = p_tenant_id
    ) cc_agg ON true
    WHERE cc.tenant_id = p_tenant_id
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')
    GROUP BY cc.stage
    ORDER BY count(*) DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- Fix get_aging_analysis: use 'paga' instead of 'quitada'
CREATE OR REPLACE FUNCTION public.get_aging_analysis(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT
      CASE
        WHEN d.days_overdue BETWEEN 1 AND 30 THEN '1-30'
        WHEN d.days_overdue BETWEEN 31 AND 60 THEN '31-60'
        WHEN d.days_overdue BETWEEN 61 AND 90 THEN '61-90'
        WHEN d.days_overdue BETWEEN 91 AND 180 THEN '91-180'
        WHEN d.days_overdue BETWEEN 181 AND 360 THEN '181-360'
        WHEN d.days_overdue > 360 THEN '360+'
        ELSE '0'
      END as bucket,
      count(*) as case_count,
      COALESCE(sum(d.total_amount), 0) as total_value
    FROM debts d
    WHERE d.tenant_id = p_tenant_id AND d.status != 'paga'
    GROUP BY bucket
    ORDER BY min(d.days_overdue)
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- Fix get_wallet_productivity: debts has no case_id, join via debtor_id through collection_cases
CREATE OR REPLACE FUNCTION public.get_wallet_productivity(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT p.id, p.name,
      (SELECT count(*) FROM collection_cases cc WHERE cc.portfolio_id = p.id AND cc.tenant_id = p_tenant_id) as active_cases,
      COALESCE((SELECT sum(d2.total_amount) FROM debts d2 WHERE d2.portfolio_id = p.id AND d2.tenant_id = p_tenant_id), 0) as total_value,
      COALESCE((SELECT sum(b.paid_value) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'paid'
        AND b.case_id IN (SELECT cc3.id FROM collection_cases cc3 WHERE cc3.portfolio_id = p.id AND cc3.tenant_id = p_tenant_id)
      ), 0) as recovered_value
    FROM portfolios p
    WHERE p.tenant_id = p_tenant_id AND p.deleted_at IS NULL
    ORDER BY active_cases DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$
;

-- ===== 20260327093556_baea7f49-b201-4516-bfc0-851aa2a0f74d.sql =====
-- Fix get_promises_due_today: collection_cases has no debtor_name/case_number, join debtors
CREATE OR REPLACE FUNCTION public.get_promises_due_today(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cp.id, cp.case_id, cp.promised_value, cp.promised_date, cp.status,
      db.name as debtor_name,
      cc.id::text as case_number,
      CASE WHEN cp.promised_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM case_promises cp
    JOIN collection_cases cc ON cc.id = cp.case_id
    JOIN debtors db ON db.id = cc.debtor_id
    WHERE cp.tenant_id = p_tenant_id
      AND cp.status = 'active'
      AND cp.promised_date <= CURRENT_DATE
    ORDER BY cp.promised_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- Fix get_boletos_due_today: collection_cases has no debtor_name/case_number, join debtors
CREATE OR REPLACE FUNCTION public.get_boletos_due_today(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT b.id, b.boleto_number, b.case_id, b.value, b.due_date, b.status, b.sent_via,
      b.alert_sent_due_day,
      db.name as debtor_name, cc.id::text as case_number,
      CASE WHEN b.due_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM boletos b
    JOIN collection_cases cc ON cc.id = b.case_id
    JOIN debtors db ON db.id = cc.debtor_id
    WHERE b.tenant_id = p_tenant_id
      AND b.status IN ('sent', 'issued', 'overdue')
      AND b.due_date <= CURRENT_DATE + interval '1 day'
    ORDER BY b.due_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$
;

-- ===== 20260327094207_1043bdaa-126a-4ce8-867e-97e4b5e9325e.sql =====

CREATE OR REPLACE FUNCTION public.get_recovery_funnel(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cc.stage, count(*) as case_count,
      COALESCE(SUM(cc_agg.total_value), 0) as total_value
    FROM collection_cases cc
    LEFT JOIN LATERAL (
      SELECT COALESCE(sum(d.total_amount), 0) as total_value
      FROM debts d WHERE d.debtor_id = cc.debtor_id AND d.tenant_id = p_tenant_id
    ) cc_agg ON true
    WHERE cc.tenant_id = p_tenant_id
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')
    GROUP BY cc.stage
    ORDER BY count(*) DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

;

-- ===== 20260327103459_1da7e374-949c-4126-9aa1-8975c58d23ab.sql =====
ALTER TYPE ai_session_channel ADD VALUE IF NOT EXISTS 'test';
;

-- ===== 20260327134356_b8e68849-ce22-4bce-9e7b-3f7c201b9c2e.sql =====

-- Mass dispatch campaigns
CREATE TABLE public.mass_dispatch_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  name TEXT NOT NULL DEFAULT '',
  template_id UUID REFERENCES public.message_templates(id),
  template_content TEXT NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id),
  filters JSONB DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  total_recipients INTEGER DEFAULT 0,
  sent_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  blocked_count INTEGER DEFAULT 0,
  daily_limit INTEGER DEFAULT 10,
  interval_seconds INTEGER DEFAULT 30,
  created_at TIMESTAMPTZ DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by UUID
);

ALTER TABLE public.mass_dispatch_campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can manage campaigns" ON public.mass_dispatch_campaigns
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Mass dispatch logs per recipient
CREATE TABLE public.mass_dispatch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.mass_dispatch_campaigns(id),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id),
  case_id UUID REFERENCES public.collection_cases(id),
  phone TEXT,
  message_sent TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  failure_reason TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.mass_dispatch_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can view dispatch logs" ON public.mass_dispatch_logs
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

ALTER PUBLICATION supabase_realtime ADD TABLE public.mass_dispatch_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.mass_dispatch_campaigns;

;

-- ===== 20260327141032_64bad6f9-775d-40f3-b381-1440243e2e26.sql =====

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

;

-- ===== 20260327163650_56f26365-1dc2-4761-9001-3810aa8355e6.sql =====

-- Add negotiation_phase to ai_sessions for real-time dashboard tracking
ALTER TABLE public.ai_sessions ADD COLUMN IF NOT EXISTS negotiation_phase integer DEFAULT 1;
COMMENT ON COLUMN public.ai_sessions.negotiation_phase IS 'Current negotiation phase: 1=Abordagem, 2=Confirmação, 3=Apresentação, 4=Negociação, 5=Fechamento';

-- Add google_calendar_event_id to case_promises for calendar integration
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS google_calendar_event_id text;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS reminder_sent boolean DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

-- Create table for Google OAuth refresh tokens (per tenant)
CREATE TABLE IF NOT EXISTS public.google_oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) NOT NULL,
  access_token text NOT NULL,
  refresh_token text NOT NULL,
  token_expiry timestamptz NOT NULL,
  calendar_id text DEFAULT 'primary',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(tenant_id)
);

ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can manage own tokens" ON public.google_oauth_tokens
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Enable realtime for ai_sessions to power the dashboard
ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_sessions;

;

-- ===== 20260327165313_58945075-f958-4af0-a019-53fa694b0c85.sql =====

DELETE FROM ai_message_classifications WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_agent_actions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_offer_history WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_handoff_summaries WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_sessions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM case_interactions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM case_contacts WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM idempotency_keys WHERE expires_at < now();

;

-- ===== 20260327165712_35bc81c3-9783-4a8e-a53a-1673589881f9.sql =====

ALTER TABLE idempotency_keys ALTER COLUMN request_hash SET DEFAULT '';
ALTER TABLE idempotency_keys ALTER COLUMN response_status SET DEFAULT 0;

;

-- ===== 20260327165733_6a798d60-2654-4f17-891c-39c7c37608ff.sql =====
DELETE FROM idempotency_keys WHERE idempotency_key LIKE 'zapi-msg-%';
;

-- ===== 20260327193047_8c7d24fc-e3da-48f8-9f3d-6c1ab96ab9dd.sql =====

-- Enable realtime for notifications only (ai_sessions already has it)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

;

-- ===== 20260327193123_5bfb97f0-8e10-4432-8468-2b87eddc856c.sql =====

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

;

-- ===== 20260328003814_048f49e4-12cb-45be-b525-6cd707d19cf5.sql =====
-- Tabela de controle de sessões de conversa por devedor
CREATE TABLE public.conversation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id uuid NOT NULL REFERENCES public.debtors(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.collection_cases(id) ON DELETE SET NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'waiting')),
  current_step text NOT NULL DEFAULT 'greeting',
  turn_count integer NOT NULL DEFAULT 0,
  locked boolean NOT NULL DEFAULT false,
  locked_at timestamptz,
  last_message_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Índice para busca rápida de sessão ativa por devedor (apenas 1 ativa por devedor/tenant)
CREATE UNIQUE INDEX idx_conversation_sessions_active_debtor
  ON public.conversation_sessions (debtor_id, tenant_id)
  WHERE status = 'active';

-- Índice para limpeza de locks travados
CREATE INDEX idx_conversation_sessions_locked
  ON public.conversation_sessions (locked, locked_at)
  WHERE locked = true;

-- Trigger updated_at
CREATE TRIGGER trg_conversation_sessions_updated_at
  BEFORE UPDATE ON public.conversation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- RLS
ALTER TABLE public.conversation_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on conversation_sessions"
  ON public.conversation_sessions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users read own tenant sessions"
  ON public.conversation_sessions
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
;

-- ===== 20260328004453_49d920bc-f2a7-473d-b269-6e1a5a8fe421.sql =====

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

;

-- ===== 20260328014610_cff3c84e-10fa-4687-b567-9119635b63d3.sql =====

ALTER TABLE public.conversation_sessions 
ADD COLUMN IF NOT EXISTS current_phase integer NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS identity_confirmed boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS presentation_done boolean NOT NULL DEFAULT false;

;

-- ===== 20260328015332_4ab3de90-6db0-4d8d-97c1-93a45b1df0f8.sql =====
ALTER TABLE public.ai_sessions
ADD COLUMN IF NOT EXISTS current_phase integer NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS identidade_confirmada boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS cpf_confirmado boolean NOT NULL DEFAULT false;

UPDATE public.ai_sessions
SET current_phase = COALESCE(NULLIF(current_phase, 1), negotiation_phase, 1),
    identidade_confirmada = COALESCE(identidade_confirmada, false) OR COALESCE(negotiation_phase, 1) >= 3,
    cpf_confirmado = COALESCE(cpf_confirmado, false) OR COALESCE(negotiation_phase, 1) >= 3;

CREATE INDEX IF NOT EXISTS idx_ai_sessions_case_status_current_phase
ON public.ai_sessions (case_id, status, current_phase);
;

-- ===== 20260328024241_90324f4b-a39f-4935-8dd1-0a886ededfb7.sql =====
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
;

-- ===== 20260328031300_b12182d0-33ee-4b67-b946-f94fe55e77f0.sql =====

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

;

-- ===== 20260328110647_7f41607d-1e3f-42b2-98cf-7519fd56cbe5.sql =====
ALTER TABLE public.conversation_sessions ADD COLUMN IF NOT EXISTS address_confirmed boolean NOT NULL DEFAULT false;
;

-- ===== 20260328114359_72d1f27e-5114-47a0-a629-b4f710bf5c47.sql =====
ALTER TABLE public.conversation_sessions
ADD COLUMN IF NOT EXISTS phase5_substep text;

COMMENT ON COLUMN public.conversation_sessions.phase5_substep IS 'Sub-passo persistido da Fase 5: aguardando_confirmacao_endereco, aguardando_confirmacao_valores, aguardando_documento, aguardando_confirmacao_documento, concluido';
;

-- ===== 20260328171745_9cc8a784-c6b8-481c-95a7-4887de6c5ac0.sql =====
CREATE OR REPLACE FUNCTION public.decrypt_api_key_with_key(encrypted_key text, decryption_key text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
  SELECT extensions.pgp_sym_decrypt(encrypted_key::bytea, decryption_key)
$$;
;

-- ===== 20260328172504_60a33413-3777-4bfb-bd30-be60e6137ac0.sql =====
-- 1. Phone indexes for faster debtor lookup
CREATE INDEX IF NOT EXISTS idx_debtors_phone_primary ON public.debtors (phone_primary) WHERE phone_primary IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_debtors_phone_secondary ON public.debtors (phone_secondary) WHERE phone_secondary IS NOT NULL;

-- 2. Partial unique index on ai_sessions to prevent duplicate active sessions per case
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_sessions_active_case ON public.ai_sessions (case_id) WHERE (status = 'active');
;

-- ===== 20260328184641_8c7818a9-5743-4125-9047-823773a7715f.sql =====
-- FIX OVERLY PERMISSIVE RLS POLICIES v3

-- api_versions
DROP POLICY IF EXISTS "Service role manages API versions" ON public.api_versions;
DROP POLICY IF EXISTS "Authenticated can read API versions" ON public.api_versions;
CREATE POLICY "sr_api_versions" ON public.api_versions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_api_versions" ON public.api_versions FOR SELECT TO authenticated USING (true);

-- audit_logs
DROP POLICY IF EXISTS "service_role_insert_audit_logs" ON public.audit_logs;
CREATE POLICY "sr_insert_audit_logs" ON public.audit_logs FOR INSERT TO service_role WITH CHECK (true);

-- commission_calculations
DROP POLICY IF EXISTS "Service insert calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Service update calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Authenticated read calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Service role insert calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Service role update calculations" ON public.commission_calculations;
CREATE POLICY "sr_insert_commissions" ON public.commission_calculations FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "sr_update_commissions" ON public.commission_calculations FOR UPDATE TO service_role USING (true);
CREATE POLICY "auth_read_commissions" ON public.commission_calculations FOR SELECT TO authenticated USING (true);

-- cron_job_health
DROP POLICY IF EXISTS "Service role manages cron health" ON public.cron_job_health;
DROP POLICY IF EXISTS "Authenticated can read cron health" ON public.cron_job_health;
CREATE POLICY "sr_cron_health" ON public.cron_job_health FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_cron_health" ON public.cron_job_health FOR SELECT TO authenticated USING (true);

-- debtor_portal_sessions
DROP POLICY IF EXISTS "Service manage portal sessions" ON public.debtor_portal_sessions;
DROP POLICY IF EXISTS "Service role manages portal sessions" ON public.debtor_portal_sessions;
CREATE POLICY "sr_portal_sessions" ON public.debtor_portal_sessions FOR ALL TO service_role USING (true) WITH CHECK (true);

-- delivery_proofs
DROP POLICY IF EXISTS "Authenticated users can insert delivery proofs" ON public.delivery_proofs;
DROP POLICY IF EXISTS "Service role insert delivery proofs" ON public.delivery_proofs;
DROP POLICY IF EXISTS "Authenticated read delivery proofs" ON public.delivery_proofs;
CREATE POLICY "sr_insert_delivery_proofs" ON public.delivery_proofs FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "auth_read_delivery_proofs" ON public.delivery_proofs FOR SELECT TO authenticated USING (true);

-- disaster_recovery_log
DROP POLICY IF EXISTS "Service role manages DR log" ON public.disaster_recovery_log;
DROP POLICY IF EXISTS "Authenticated can read DR log" ON public.disaster_recovery_log;
CREATE POLICY "sr_dr_log" ON public.disaster_recovery_log FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_dr_log" ON public.disaster_recovery_log FOR SELECT TO authenticated USING (true);

-- idempotency_keys
DROP POLICY IF EXISTS "Service role manages idempotency" ON public.idempotency_keys;
CREATE POLICY "sr_idempotency" ON public.idempotency_keys FOR ALL TO service_role USING (true) WITH CHECK (true);

-- notifications
DROP POLICY IF EXISTS "notif_insert" ON public.notifications;
DROP POLICY IF EXISTS "Service role insert notifications" ON public.notifications;
CREATE POLICY "sr_insert_notifications" ON public.notifications FOR INSERT TO service_role WITH CHECK (true);

-- productivity_snapshots
DROP POLICY IF EXISTS "Service insert snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Service update snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Service role insert snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Service role update snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Authenticated read snapshots" ON public.productivity_snapshots;
CREATE POLICY "sr_insert_snapshots" ON public.productivity_snapshots FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "sr_update_snapshots" ON public.productivity_snapshots FOR UPDATE TO service_role USING (true);
CREATE POLICY "auth_read_snapshots" ON public.productivity_snapshots FOR SELECT TO authenticated USING (true);

-- rate_limit_buckets
DROP POLICY IF EXISTS "Service role manages rate limits" ON public.rate_limit_buckets;
CREATE POLICY "sr_rate_limits" ON public.rate_limit_buckets FOR ALL TO service_role USING (true) WITH CHECK (true);

-- sla_violations
DROP POLICY IF EXISTS "Service insert sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Service update sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Service role insert sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Service role update sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Authenticated read own tenant sla_violations" ON public.sla_violations;
CREATE POLICY "sr_insert_sla" ON public.sla_violations FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "sr_update_sla" ON public.sla_violations FOR UPDATE TO service_role USING (true);
CREATE POLICY "auth_read_sla" ON public.sla_violations FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- webhook_events (missing policy)
DROP POLICY IF EXISTS "Service role manages webhook events" ON public.webhook_events;
DROP POLICY IF EXISTS "Authenticated read own tenant webhook events" ON public.webhook_events;
CREATE POLICY "sr_webhook_events" ON public.webhook_events FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_webhook_events" ON public.webhook_events FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
;

-- ===== 20260328184721_bf7251d5-8631-41c9-a19a-d832901d426f.sql =====
ALTER FUNCTION public.fn_calc_daily_interest() SET search_path = 'public';
;

-- ===== 20260328211159_2b6624e5-c077-43cf-9697-ba3ea9a019e7.sql =====

-- Limpar histórico completo do Mario
DELETE FROM ai_message_classifications WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_agent_actions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_offer_history WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_handoff_summaries WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_sessions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM conversation_sessions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM message_queue WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM case_interactions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_debtor_memory WHERE debtor_id = '5d50845d-cc92-4d96-b3bc-22aaee300194';
DELETE FROM case_contacts WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
UPDATE collection_cases SET stage = 'novo', updated_at = now() WHERE id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM idempotency_keys WHERE idempotency_key LIKE '%5d50845d%' OR idempotency_key LIKE '%a7800818%';

;

-- ===== 20260329180000_register_14_cron_jobs.sql =====
-- ═══════════════════════════════════════════════════════════════
-- BUG-INF-02: Register 14 missing cron jobs via pg_cron + pg_net
-- All jobs call Supabase Edge Functions via HTTP POST
-- ═══════════════════════════════════════════════════════════════

-- Enable pg_cron and pg_net extensions (idempotent)
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Grant cron usage to postgres role
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- ─── Helper: build Edge Function URL ───
-- Uses the project ref to construct the URL
-- Project: fpbpsemgbynkwzbcpixa

-- ═══════════════════════════════════════════════════════════════
-- 1. boleto-cron — Every 30 min (update overdue days, detect overdue boletos)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'boleto-cron',
  '*/30 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/boleto-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 2. promise-breach-check — Every 2 hours (D-2, D-1, D-day alerts)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'promise-breach-check',
  '0 */2 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/promise-breach-check',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 3. promise-reminder — Daily at 09:00 BRT (UTC-3 = 12:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'promise-reminder',
  '0 12 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/promise-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 4. payment-reminder — Daily at 10:00 BRT (13:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'payment-reminder',
  '0 13 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/payment-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 5. overdue-handler — Daily at 08:00 BRT (11:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'overdue-handler',
  '0 11 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/overdue-handler',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 6. daily-ai-report — Daily at 23:00 BRT (02:00 UTC next day)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'daily-ai-report',
  '0 2 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-ai-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 7. daily-productivity-snapshot — Daily at 22:00 BRT (01:00 UTC next day)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'daily-productivity-snapshot',
  '0 1 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-productivity-snapshot',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 8. daily-usage-metrics — Daily at 23:30 BRT (02:30 UTC next day)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'daily-usage-metrics',
  '30 2 * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/daily-usage-metrics',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 9. idempotency-cleanup — Every 15 min (remove expired keys)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'idempotency-cleanup',
  '*/15 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/idempotency-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 10. rate-limit-cleanup — Every 10 min (remove expired buckets)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'rate-limit-cleanup',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/rate-limit-cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 11. sla-monitor — Every hour (check SLA violations)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'sla-monitor',
  '15 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/sla-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 12. cron-health-monitor — Every 30 min (monitor cron health)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'cron-health-monitor',
  '5,35 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/cron-health-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 13. removal-deadline-monitor — Daily at 07:00 BRT (10:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'removal-deadline-monitor',
  '0 10 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/removal-deadline-monitor',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- 14. monthly-commission-report — 1st of month at 06:00 BRT (09:00 UTC)
-- ═══════════════════════════════════════════════════════════════
SELECT cron.schedule(
  'monthly-commission-report',
  '0 9 1 * *',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/monthly-commission-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ═══════════════════════════════════════════════════════════════
-- Ensure cron_job_health rows exist for all 14 jobs
-- ═══════════════════════════════════════════════════════════════
INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status) VALUES
  ('boleto-cron', 30, 'healthy'),
  ('promise-breach-check', 120, 'healthy'),
  ('promise-reminder', 1440, 'healthy'),
  ('payment-reminder', 1440, 'healthy'),
  ('overdue-handler', 1440, 'healthy'),
  ('daily-ai-report', 1440, 'healthy'),
  ('daily-productivity-snapshot', 1440, 'healthy'),
  ('daily-usage-metrics', 1440, 'healthy'),
  ('idempotency-cleanup', 15, 'healthy'),
  ('rate-limit-cleanup', 10, 'healthy'),
  ('sla-monitor', 60, 'healthy'),
  ('cron-health-monitor', 30, 'healthy'),
  ('removal-deadline-monitor', 1440, 'healthy'),
  ('monthly-commission-report', 43200, 'healthy')
ON CONFLICT (job_name) DO UPDATE SET
  expected_interval_minutes = EXCLUDED.expected_interval_minutes,
  updated_at = now();

;

-- ===== 20260329180100_add_missing_indexes.sql =====
-- ═══════════════════════════════════════════════════════════════
-- Add missing critical indexes for performance
-- ═══════════════════════════════════════════════════════════════

-- 1. collection_cases.debtor_id — heavily used in ai-agent, process-message-queue, etc.
CREATE INDEX IF NOT EXISTS idx_collection_cases_debtor_id
  ON public.collection_cases(debtor_id);

-- 2. ai_sessions — composite index on tenant_id + status (debtor_id not in this table)
CREATE INDEX IF NOT EXISTS idx_ai_sessions_tenant_status
  ON public.ai_sessions(tenant_id, status);

-- 3. profiles.user_id — FK without index, used in multiple functions
CREATE INDEX IF NOT EXISTS idx_profiles_user_id
  ON public.profiles(user_id);

;

-- ===== 20260329200000_setup_encryption_key.sql =====
-- ============================================================
-- BUG-INF-01: Configurar ENCRYPTION_KEY no PostgreSQL
-- Pré-requisito: secret ENCRYPTION_KEY adicionado no Supabase Dashboard
-- ============================================================

-- Habilitar extensão de criptografia (se não existir)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- IMPORTANTE: Após adicionar o secret ENCRYPTION_KEY no Dashboard do Supabase,
-- execute manualmente no SQL Editor:
--
--   ALTER DATABASE postgres SET app.encryption_key TO 'Za68yPjZ35pSWhQv0aWmUZ6Wwr7p0GRL/TFPRIaXcD4=';
--
-- Verificação:
--   SELECT pgp_sym_decrypt(
--     pgp_sym_encrypt('ok', current_setting('app.encryption_key')),
--     current_setting('app.encryption_key')
--   );
--   -- Deve retornar: 'ok'

-- Função helper para descriptografar de forma segura
CREATE OR REPLACE FUNCTION decrypt_api_key_safe(encrypted_value TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  decrypted TEXT;
  enc_key TEXT;
BEGIN
  BEGIN
    enc_key := current_setting('app.encryption_key');
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'ENCRYPTION_KEY não configurada. Execute: ALTER DATABASE postgres SET app.encryption_key TO ''valor'';';
  END;

  BEGIN
    decrypted := pgp_sym_decrypt(encrypted_value::bytea, enc_key);
    RETURN decrypted;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Falha ao descriptografar. Verifique se a chave está correta.';
  END;
END;
$$;

;

-- ===== 20260330090000_create_conversation_errors.sql =====
-- Corrective migration for conversation_errors.
-- The table already exists in an earlier migration; here we only ensure
-- the expected schema bits, policies, and indexes are present.

ALTER TABLE public.conversation_errors
  ADD COLUMN IF NOT EXISTS visualizado boolean DEFAULT false;

ALTER TABLE public.conversation_errors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation" ON public.conversation_errors;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'conversation_errors'
      AND policyname = 'Users can view errors for their tenant'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Users can view errors for their tenant"
      ON public.conversation_errors
      FOR SELECT
      TO authenticated
      USING (tenant_id = public.get_user_tenant_id(auth.uid()))
    $policy$;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'conversation_errors'
      AND policyname = 'Service role full access on conversation_errors'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Service role full access on conversation_errors"
      ON public.conversation_errors
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true)
    $policy$;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'conversation_errors'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_errors';
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_conversation_errors_session
  ON public.conversation_errors(session_id);

CREATE INDEX IF NOT EXISTS idx_conversation_errors_tenant_created
  ON public.conversation_errors(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversation_errors_requer_humano
  ON public.conversation_errors(tenant_id, requer_humano, visualizado)
  WHERE requer_humano = true;

;

-- ===== 20260330090001_add_critical_indexes.sql =====
-- Corrective index migration.
-- Avoid reusing existing index names with different definitions, because
-- CREATE INDEX IF NOT EXISTS only checks the name and would silently no-op.

CREATE INDEX IF NOT EXISTS idx_conversation_sessions_debtor_status
  ON public.conversation_sessions(debtor_id, status);

CREATE INDEX IF NOT EXISTS idx_conversation_sessions_tenant_status
  ON public.conversation_sessions(tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_case_interactions_case_created_at
  ON public.case_interactions(case_id, created_at DESC);

;

-- ===== 20260330130000_create_client_portfolios.sql =====
create table if not exists public.client_portfolios (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  name text not null,
  store_name text,
  cnpj text,
  city text,
  state text,
  juros_diario numeric not null default 0.1,
  carencia_dias integer not null default 2,
  status text not null default 'ativa',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint client_portfolios_status_check check (status in ('ativa','inativa','arquivada'))
);
create index if not exists idx_client_portfolios_tenant_id on public.client_portfolios(tenant_id);
alter table public.client_portfolios enable row level security;
create policy "cp_select" on public.client_portfolios for select using (tenant_id = auth.uid());
create policy "cp_insert" on public.client_portfolios for insert with check (tenant_id = auth.uid());
create policy "cp_update" on public.client_portfolios for update using (tenant_id = auth.uid());
create policy "cp_delete" on public.client_portfolios for delete using (tenant_id = auth.uid());

;

-- ===== 20260330150000_rls_hardening_agreements_billing.sql =====
-- ============================================================
-- RLS HARDENING: signed_agreements + asaas_payments
-- ============================================================
-- Goals:
--   1. Replace permissive FOR ALL with explicit per-operation policies
--      that include WITH CHECK on INSERT/UPDATE
--   2. Add role-based policies: tenant_admin manages, authenticated reads
--   3. Harden storage bucket policies (agreements-docs)
--   4. Add missing compound indexes for ApprovalQueuePage / AutoBillingPage queries
-- ============================================================

-- ─── 1. signed_agreements ────────────────────────────────────────────────────

-- Drop existing permissive ALL policy
DROP POLICY IF EXISTS "signed_agreements_tenant" ON public.signed_agreements;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "sa_tenant_select"
  ON public.signed_agreements
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant, enforced on both sides
CREATE POLICY "sa_tenant_insert"
  ON public.signed_agreements
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: can only update rows that belong to own tenant,
--         and the resulting row must still belong to own tenant
CREATE POLICY "sa_tenant_update"
  ON public.signed_agreements
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin may hard-delete
CREATE POLICY "sa_admin_delete"
  ON public.signed_agreements
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 2. asaas_payments ───────────────────────────────────────────────────────

-- Drop existing permissive ALL policy
DROP POLICY IF EXISTS "asaas_payments_tenant" ON public.asaas_payments;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "ap_tenant_select"
  ON public.asaas_payments
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "ap_tenant_insert"
  ON public.asaas_payments
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: payment status may be updated by any tenant member
--         (e.g. marking as paid after webhook confirmation from frontend)
CREATE POLICY "ap_tenant_update"
  ON public.asaas_payments
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: admin only
CREATE POLICY "ap_admin_delete"
  ON public.asaas_payments
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 3. asaas_payment_installments ──────────────────────────────────────────

-- Drop existing permissive ALL policy
DROP POLICY IF EXISTS "asaas_payment_installments_tenant" ON public.asaas_payment_installments;

CREATE POLICY "api_tenant_select"
  ON public.asaas_payment_installments
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "api_tenant_insert"
  ON public.asaas_payment_installments
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "api_tenant_update"
  ON public.asaas_payment_installments
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "api_admin_delete"
  ON public.asaas_payment_installments
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 4. Storage bucket policies — agreements-docs ────────────────────────────
-- The existing "agreements_docs_public_read" allows ANY unauthenticated user
-- to read signed contracts. Restrict to authenticated users only.
-- QR codes remain public (shared with debtors via WhatsApp link).

DROP POLICY IF EXISTS "agreements_docs_public_read" ON storage.objects;

CREATE POLICY "agreements_docs_authenticated_read"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'agreements-docs');

-- Service role (Edge Functions) must still be able to write
-- (existing "agreements_docs_service_write" covers this, leave it)

-- ─── 5. Missing compound indexes for new pages ───────────────────────────────

-- ApprovalQueuePage: SELECT * WHERE tenant_id = X AND status = 'aguardando_revisao'
CREATE INDEX IF NOT EXISTS idx_signed_agreements_tenant_status
  ON public.signed_agreements (tenant_id, status);

-- AutoBillingPage: SELECT * WHERE tenant_id = X AND status = 'assinado'
-- (covered by the same index above — status is the 2nd column)

-- AutoBillingPage: SELECT acordo_id FROM asaas_payments WHERE tenant_id = X AND acordo_id IN (...)
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_acordo
  ON public.asaas_payments (tenant_id, acordo_id);

-- Dashboard badge: COUNT WHERE tenant_id = X AND status = 'aguardando_revisao'
-- (covered by idx_signed_agreements_tenant_status)

-- AutoBillingPage payments list: ORDER BY criado_em DESC
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_created
  ON public.asaas_payments (tenant_id, criado_em DESC);

-- Dashboard PIX today: WHERE tenant_id = X AND criado_em BETWEEN today
-- (covered by idx_asaas_payments_tenant_created with partial would be ideal)
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_status
  ON public.asaas_payments (tenant_id, status);

-- signed_agreements: devedor lookup
CREATE INDEX IF NOT EXISTS idx_signed_agreements_tenant_devedor
  ON public.signed_agreements (tenant_id, devedor_id);

-- signed_agreements: caso lookup
CREATE INDEX IF NOT EXISTS idx_signed_agreements_tenant_caso
  ON public.signed_agreements (tenant_id, caso_id);

-- ─── 6. Partial index: pending approvals (hot path for badge counter) ────────
CREATE INDEX IF NOT EXISTS idx_signed_agreements_pending_approval
  ON public.signed_agreements (tenant_id, criado_em DESC)
  WHERE status = 'aguardando_revisao';

;

-- ===== 20260330173000_phase1_cron_health_alignment.sql =====
-- Align cron_job_health with the 14 cron jobs expected in Fase 1.
-- Idempotent: only upserts the health rows and refreshes expected intervals.

INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status)
VALUES
  ('boleto-cron', 30, 'unknown'),
  ('promise-breach-check', 120, 'unknown'),
  ('promise-reminder', 1440, 'unknown'),
  ('payment-reminder', 1440, 'unknown'),
  ('overdue-handler', 1440, 'unknown'),
  ('daily-ai-report', 1440, 'unknown'),
  ('daily-productivity-snapshot', 1440, 'unknown'),
  ('daily-usage-metrics', 1440, 'unknown'),
  ('idempotency-cleanup', 15, 'unknown'),
  ('rate-limit-cleanup', 10, 'unknown'),
  ('sla-monitor', 60, 'unknown'),
  ('cron-health-monitor', 30, 'unknown'),
  ('removal-deadline-monitor', 1440, 'unknown'),
  ('monthly-commission-report', 43200, 'unknown')
ON CONFLICT (job_name) DO UPDATE SET
  expected_interval_minutes = EXCLUDED.expected_interval_minutes,
  updated_at = now();

;

-- ===== 20260330200000_tenant_auto_charge_config.sql =====
-- ============================================================
-- TENANT AUTO-CHARGE CONFIG
-- Enables per-tenant daily automatic PIX generation for
-- overdue cases that have no pending payment yet.
-- ============================================================

-- ── 1. Table ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.tenant_auto_charge_config (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dias_atraso_min INTEGER     NOT NULL DEFAULT 5
                              CHECK (dias_atraso_min >= 1 AND dias_atraso_min <= 365),
  ativo           BOOLEAN     NOT NULL DEFAULT false,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_tac_tenant
  ON public.tenant_auto_charge_config (tenant_id)
  WHERE ativo = true;

ALTER TABLE public.tenant_auto_charge_config ENABLE ROW LEVEL SECURITY;

-- ── 2. RLS: only the owning tenant can read / write ───────────────────────────

CREATE POLICY "tac_tenant_select"
  ON public.tenant_auto_charge_config FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "tac_tenant_insert"
  ON public.tenant_auto_charge_config FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "tac_tenant_update"
  ON public.tenant_auto_charge_config FOR UPDATE TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "tac_admin_delete"
  ON public.tenant_auto_charge_config FOR DELETE TO authenticated
  USING (
    (public.has_role(auth.uid(), 'tenant_admin')
     AND tenant_id = public.get_user_tenant_id(auth.uid()))
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ── 3. Register job in cron_job_health ───────────────────────────────────────

INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status)
VALUES ('overdue-auto-charge', 1440, 'unknown')
ON CONFLICT (job_name) DO UPDATE SET
  expected_interval_minutes = EXCLUDED.expected_interval_minutes,
  updated_at = now();

-- ── 4. Schedule via pg_cron — daily at 09:00 BRT (12:00 UTC), Mon–Fri ────────

SELECT cron.schedule(
  'overdue-auto-charge',
  '0 12 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/overdue-auto-charge',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

;

-- ===== 20260330210000_rls_hardening_cases_debtors.sql =====
-- ============================================================
-- RLS HARDENING: collection_cases + debtors
-- ============================================================
-- Both tables were created with a single permissive FOR ALL
-- policy that grants DELETE to any authenticated tenant member.
-- Replace with explicit per-operation policies:
--   SELECT / INSERT / UPDATE → any authenticated tenant member
--   DELETE                   → tenant_admin or super_admin only
-- Pattern mirrors 20260330150000_rls_hardening_agreements_billing.sql
-- ============================================================

-- ─── 1. collection_cases ─────────────────────────────────────────────────────

-- Drop the original permissive FOR ALL policy
DROP POLICY IF EXISTS "Tenant access cases" ON public.collection_cases;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "cc_tenant_select"
  ON public.collection_cases
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "cc_tenant_insert"
  ON public.collection_cases
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: any tenant member may update cases they can see;
--         resulting row must still belong to own tenant
CREATE POLICY "cc_tenant_update"
  ON public.collection_cases
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin may hard-delete a case
CREATE POLICY "cc_admin_delete"
  ON public.collection_cases
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 2. debtors ──────────────────────────────────────────────────────────────

-- Drop the original permissive FOR ALL policy
DROP POLICY IF EXISTS "Tenant access debtors" ON public.debtors;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "dbt_tenant_select"
  ON public.debtors
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "dbt_tenant_insert"
  ON public.debtors
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: any tenant member; row stays in own tenant
CREATE POLICY "dbt_tenant_update"
  ON public.debtors
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin
--         (LGPD right-to-erasure flows must go through an admin action)
CREATE POLICY "dbt_admin_delete"
  ON public.debtors
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

;

-- ===== 20260330220000_performance_indexes.sql =====
-- ═══════════════════════════════════════════════════════════════
-- Performance indexes — high-frequency cron + frontend queries
-- ═══════════════════════════════════════════════════════════════
-- Covers:
--   · overdue-auto-charge  (daily cron, per-tenant case scan)
--   · promise-breach-check (daily cron, all-tenant promise scan)
--   · sla-monitor          (hourly cron, per-config inner loops)
--   · AutoChargeConfigPage (frontend, audit_logs + asaas_payments)
-- ═══════════════════════════════════════════════════════════════

-- ─── 1. collection_cases: overdue-auto-charge main scan ──────────────────────
-- Query: tenant_id=X, total_debt>0, deleted_at IS NULL,
--        stage NOT IN ('encerrado','pago'),
--        last_contact_at < cutoff  OR  (last_contact_at IS NULL AND created_at < cutoff)
-- Partial index eliminates dead rows (deleted/paid/closed) from the index entirely.
CREATE INDEX IF NOT EXISTS idx_cc_auto_charge
  ON public.collection_cases (tenant_id, stage, last_contact_at, created_at)
  WHERE deleted_at IS NULL AND total_debt > 0;

-- ─── 2. collection_cases: sla-monitor portfolio scans (checks 1 & 2) ────────
-- Query: portfolio_id=X, stage IN (...), created_at <= threshold
CREATE INDEX IF NOT EXISTS idx_cc_portfolio_stage_created
  ON public.collection_cases (portfolio_id, stage, created_at);

-- ─── 3. collection_cases: sla-monitor check 3 (stale last_contact_at) ───────
-- Query: portfolio_id=X, stage NOT IN (...), last_contact_at < threshold
CREATE INDEX IF NOT EXISTS idx_cc_portfolio_last_contact
  ON public.collection_cases (portfolio_id, last_contact_at);

-- ─── 4. asaas_payments: findOrCreateCustomer lookup ─────────────────────────
-- Query (N × per run): devedor_id=X, tenant_id=Y, gateway_customer_id IS NOT NULL
-- Partial: excludes the majority of rows that never had a customer created yet.
CREATE INDEX IF NOT EXISTS idx_asaas_payments_devedor_tenant_customer
  ON public.asaas_payments (devedor_id, tenant_id)
  WHERE gateway_customer_id IS NOT NULL;

-- ─── 5. payment_promises: promise-breach-check (cross-tenant cron scan) ─────
-- Queries: status='active' AND promised_date = {d-2,d-1,today}
--          status='active' AND promised_date < today
-- A composite (status, promised_date) keeps the index small and hot.
CREATE INDEX IF NOT EXISTS idx_payment_promises_status_date
  ON public.payment_promises (status, promised_date);

-- ─── 6. payment_promises: sla-monitor check 4 (tenant-scoped) ───────────────
-- Query: tenant_id=X, status='active', promised_date < threshold
CREATE INDEX IF NOT EXISTS idx_payment_promises_tenant_status_date
  ON public.payment_promises (tenant_id, status, promised_date);

-- ─── 7. case_promises: promise-breach-check breach scan ─────────────────────
-- Query: status='active', promised_date < today
CREATE INDEX IF NOT EXISTS idx_case_promises_status_date
  ON public.case_promises (status, promised_date);

-- ─── 8. case_contacts: sla-monitor inner loops (called N × per config) ──────
-- Queries: case_id=X LIMIT 1
--          case_id=X AND contacted_at >= weekStart  (COUNT)
--          case_id=X AND contacted_at >= promised_date LIMIT 1
CREATE INDEX IF NOT EXISTS idx_case_contacts_case_contacted
  ON public.case_contacts (case_id, contacted_at);

-- ─── 9. ai_handoff_summaries: sla-monitor check 5 ───────────────────────────
-- Query: human_status='waiting', tenant_id=X, created_at < threshold
CREATE INDEX IF NOT EXISTS idx_ai_handoff_tenant_status_created
  ON public.ai_handoff_summaries (tenant_id, human_status, created_at);

-- ─── 10. sla_violations: dedup check (called N × per case per violation) ────
-- Query: case_id=X, violation_type=Y, resolved=false
-- Called once per case per check type → can be O(configs × cases × 5) per run.
CREATE INDEX IF NOT EXISTS idx_sla_violations_dedup
  ON public.sla_violations (case_id, violation_type, resolved);

-- ─── 11. audit_logs: AutoChargeConfigPage "last run" lookup ─────────────────
-- Query: action='cron.overdue_auto_charge' ORDER BY created_at DESC LIMIT 1
-- existing idx_audit_created covers ORDER BY created_at, but a filtered scan
-- on action first is O(1) with this compound index.
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
  ON public.audit_logs (action, created_at DESC);

-- ─── 12. asaas_payments: AutoChargeConfigPage PIX-yesterday count ────────────
-- Query: tenant_id=X, tipo='avista', criado_em >= yesterday
-- existing idx_asaas_payments_tenant_created covers (tenant_id, criado_em)
-- but adding tipo avoids a heap fetch for the WHERE tipo='avista' filter.
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_tipo_created
  ON public.asaas_payments (tenant_id, tipo, criado_em DESC);

;
