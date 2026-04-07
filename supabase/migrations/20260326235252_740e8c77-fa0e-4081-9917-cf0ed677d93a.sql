
-- Enums for AI module
CREATE TYPE public.agent_personality AS ENUM ('formal', 'cordial_formal', 'cordial');
CREATE TYPE public.agent_status AS ENUM ('active', 'paused', 'staging');
CREATE TYPE public.sensitivity_level AS ENUM ('low', 'medium', 'high');
CREATE TYPE public.ai_session_status AS ENUM ('active', 'completed', 'handed_off', 'failed');
CREATE TYPE public.ai_session_channel AS ENUM ('whatsapp', 'email', 'sms');
CREATE TYPE public.ai_sentiment AS ENUM ('positive', 'neutral', 'negative', 'hostile', 'distressed');
CREATE TYPE public.offer_type AS ENUM ('upfront_discount', 'installment_plan', 'extended_deadline', 'mixed');
CREATE TYPE public.debtor_response AS ENUM ('accepted', 'refused', 'counter_proposed', 'no_response', 'unclear');
CREATE TYPE public.human_handoff_status AS ENUM ('waiting', 'in_progress', 'resolved', 'returned_to_ai');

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
