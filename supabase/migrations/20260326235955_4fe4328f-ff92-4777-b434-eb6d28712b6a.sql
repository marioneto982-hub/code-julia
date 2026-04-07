
-- Enums for negotiation module
CREATE TYPE public.neg_trail_status AS ENUM ('no_negotiation','in_approach','proposal_sent','counter_proposal_received','promise_registered','agreement_formalized','awaiting_payment','partially_paid','fully_paid','broken','closed','lost');
CREATE TYPE public.payment_modality AS ENUM ('upfront','installment_only','entry_plus_installments');
CREATE TYPE public.proposal_approval_status AS ENUM ('not_required','pending','approved','refused');
CREATE TYPE public.proposal_detail_status AS ENUM ('draft','sent','accepted','refused','expired','superseded');
CREATE TYPE public.proposal_sent_via AS ENUM ('whatsapp','email','sms','in_person','phone');
CREATE TYPE public.counter_proposal_status AS ENUM ('pending_analysis','accepted','refused','expired');
CREATE TYPE public.objection_type AS ENUM ('value_disputed','debt_denied','cant_pay_now','requests_proof','legal_threat','personal_hardship','other');
CREATE TYPE public.promise_detail_status AS ENUM ('active','fulfilled','broken','cancelled');
CREATE TYPE public.promise_payment_channel AS ENUM ('boleto','pix','bank_transfer','cash','card','other');
CREATE TYPE public.promise_confirm_channel AS ENUM ('whatsapp','email','phone','in_person');
CREATE TYPE public.agreement_detail_status AS ENUM ('active','completed','broken','cancelled');
CREATE TYPE public.installment_detail_status AS ENUM ('open','paid','overdue','cancelled','renegotiated');
CREATE TYPE public.neg_event_type AS ENUM ('trail_opened','status_changed','proposal_created','proposal_sent','proposal_accepted','proposal_refused','proposal_expired','counter_proposal_received','counter_proposal_analyzed','objection_registered','objection_resolved','promise_registered','promise_fulfilled','promise_broken','agreement_formalized','installment_paid','installment_overdue','agreement_broken','agreement_completed','collection_reopened','document_generated','alert_triggered','approval_requested','approval_granted','approval_refused');
CREATE TYPE public.neg_performer_type AS ENUM ('human','system','ai');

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
