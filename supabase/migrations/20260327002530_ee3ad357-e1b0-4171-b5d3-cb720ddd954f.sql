
-- Enums for approval module
CREATE TYPE public.approval_risk_level AS ENUM ('low', 'medium', 'high', 'critical');
CREATE TYPE public.approval_priority AS ENUM ('low', 'medium', 'high', 'urgent');
CREATE TYPE public.approval_v2_status AS ENUM ('pending', 'approved', 'refused', 'adjustment_requested', 'resubmitted', 'expired', 'cancelled', 'executed');
CREATE TYPE public.approval_decision AS ENUM ('approved', 'refused', 'adjustment_requested');
CREATE TYPE public.approval_event_type AS ENUM ('created', 'assigned', 'decision_approved', 'decision_refused', 'adjustment_requested', 'resubmitted', 'cancelled', 'expired', 'reminder_sent', 'executed', 'execution_failed');
CREATE TYPE public.approval_performer_type AS ENUM ('human', 'system');
CREATE TYPE public.approval_expiry_action AS ENUM ('cancel_action', 'escalate_to_admin', 'auto_refuse');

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
