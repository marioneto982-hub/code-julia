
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
