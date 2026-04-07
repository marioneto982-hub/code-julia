
-- ENUMS
CREATE TYPE public.app_role AS ENUM ('super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly');
CREATE TYPE public.debt_status AS ENUM ('aberta', 'em_negociacao', 'acordo_firmado', 'paga', 'prescrita', 'judicial', 'cancelada');
CREATE TYPE public.aging_bucket AS ENUM ('0-30', '31-60', '61-90', '91-180', '181-360', '360+');
CREATE TYPE public.channel_type AS ENUM ('whatsapp', 'email', 'phone', 'sms', 'letter');
CREATE TYPE public.contact_direction AS ENUM ('inbound', 'outbound');
CREATE TYPE public.agent_type AS ENUM ('ai', 'human');
CREATE TYPE public.ai_intent AS ENUM ('aceite', 'recusa', 'duvida', 'agressividade', 'silencio', 'contestacao', 'promessa');
CREATE TYPE public.negotiation_status AS ENUM ('proposta_enviada', 'contraproposta', 'aceito', 'rejeitado', 'expirado', 'cancelado');
CREATE TYPE public.payment_status AS ENUM ('pending', 'paid', 'overdue', 'cancelled');
CREATE TYPE public.approval_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE public.import_status AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE public.case_stage AS ENUM ('novo', 'contato_inicial', 'em_negociacao', 'proposta_enviada', 'acordo', 'pagamento', 'inadimplente', 'encerrado', 'juridico');
CREATE TYPE public.document_type AS ENUM ('acordo', 'confissao_divida', 'notificacao_extrajudicial');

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
