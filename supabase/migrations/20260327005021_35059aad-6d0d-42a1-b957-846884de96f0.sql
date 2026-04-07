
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
