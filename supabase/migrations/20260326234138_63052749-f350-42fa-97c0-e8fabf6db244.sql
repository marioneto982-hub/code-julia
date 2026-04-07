
-- Enums for case_interactions
CREATE TYPE public.interaction_channel AS ENUM ('whatsapp', 'email', 'call', 'internal_note', 'automated_action', 'system_action', 'approval', 'document_sent', 'boleto_sent');
CREATE TYPE public.emitter_type AS ENUM ('human', 'ai', 'system');
CREATE TYPE public.content_type AS ENUM ('text', 'audio', 'document', 'image', 'boleto', 'approval', 'system_event');
CREATE TYPE public.delivery_status AS ENUM ('sent', 'delivered', 'failed', 'pending');
CREATE TYPE public.read_status AS ENUM ('read', 'unread', 'not_applicable');
CREATE TYPE public.interaction_classification AS ENUM ('contact_attempt', 'response', 'negotiation', 'promise', 'agreement', 'document', 'payment', 'escalation', 'internal', 'system');
CREATE TYPE public.operational_sentiment AS ENUM ('positive', 'neutral', 'negative', 'hostile', 'unresponsive');
CREATE TYPE public.scheduled_message_status AS ENUM ('pending', 'sent', 'cancelled', 'failed');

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
