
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
