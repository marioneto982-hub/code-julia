
-- Enum for collection rule status
CREATE TYPE public.collection_rule_status AS ENUM ('draft', 'active', 'paused', 'archived');

-- Enum for step channel
CREATE TYPE public.rule_step_channel AS ENUM ('whatsapp', 'email', 'sms', 'call_trigger', 'internal_task');

-- Enum for no-response action
CREATE TYPE public.no_response_action AS ENUM ('next_step', 'escalate', 'pause', 'end_rule');

-- Enum for response action
CREATE TYPE public.response_action AS ENUM ('pause_rule', 'advance_stage', 'notify_operator', 'none');

-- Enum for promise action
CREATE TYPE public.promise_action AS ENUM ('suspend_until_promise_date', 'pause_rule', 'none');

-- Enum for execution status
CREATE TYPE public.rule_execution_status AS ENUM ('scheduled', 'pending_approval', 'executing', 'executed', 'blocked', 'failed', 'cancelled', 'skipped');

-- Enum for block target type
CREATE TYPE public.block_target_type AS ENUM ('case', 'debtor');

-- Enum for block channel
CREATE TYPE public.block_channel AS ENUM ('all', 'whatsapp', 'email', 'sms', 'call_trigger');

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
