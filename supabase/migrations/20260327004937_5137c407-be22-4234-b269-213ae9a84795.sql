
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
