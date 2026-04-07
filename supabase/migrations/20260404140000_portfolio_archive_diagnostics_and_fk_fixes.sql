-- Diagnóstico completo em execute_delete_client_portfolio (v_step + GET STACKED DIAGNOSTICS).
-- Correções de causa raiz:
-- 1) Trigger fn_cancel_automations_on_case_close: 'paused' não existe em ai_session_status; casts explícitos em enums.
-- 2) DELETE collection_rules bloqueado por rule_executions / case_execution_counters / rule_simulation_results (FK sem CASCADE).
-- 3) DELETE mass_dispatch_campaigns bloqueado por mass_dispatch_logs (FK sem CASCADE).

CREATE OR REPLACE FUNCTION public.fn_cancel_automations_on_case_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.stage IN ('encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
     AND OLD.stage NOT IN ('encerrado_sem_recuperacao', 'encerrado_com_recuperacao') THEN
    UPDATE public.rule_executions
    SET status = 'cancelled'::public.rule_execution_status,
        cancellation_reason = 'case_closed'
    WHERE case_id = NEW.id
      AND status IN (
        'scheduled'::public.rule_execution_status,
        'pending_approval'::public.rule_execution_status
      );

    UPDATE public.scheduled_messages
    SET status = 'cancelled'::public.scheduled_message_status
    WHERE case_id = NEW.id
      AND status = 'pending'::public.scheduled_message_status;

    UPDATE public.ai_sessions
    SET
      status = 'completed'::public.ai_session_status,
      ended_at = COALESCE(ended_at, now())
    WHERE case_id = NEW.id
      AND status IN (
        'active'::public.ai_session_status,
        'handed_off'::public.ai_session_status
      );

    UPDATE public.boletos
    SET
      status = 'cancelled'::public.boleto_v2_status,
      cancellation_reason = 'case_closed',
      cancelled_at = now(),
      updated_at = now()
    WHERE case_id = NEW.id
      AND status IN (
        'draft'::public.boleto_v2_status,
        'issued'::public.boleto_v2_status
      );

    INSERT INTO public.automation_blocks (tenant_id, target_type, target_id, reason, channel)
    VALUES (
      NEW.tenant_id,
      'case'::public.block_target_type,
      NEW.id,
      'Case closed: ' || NEW.stage::text,
      'all'::public.block_channel
    );

    INSERT INTO public.audit_logs (
      tenant_id,
      entity_type,
      entity_id,
      action,
      action_description,
      actor_type,
      source,
      criticality
    )
    VALUES (
      NEW.tenant_id,
      'case',
      NEW.id::text,
      'case.closed',
      'Case closed with stage ' || NEW.stage::text || '. All automations cancelled.',
      'system',
      'trigger',
      'high'
    );
  END IF;
  RETURN NEW;
END;
$$;


CREATE OR REPLACE FUNCTION public.execute_delete_client_portfolio(p_portfolio_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid;
  v_now timestamptz := now();
  v_actor uuid := auth.uid();
  v_debts bigint;
  v_cases bigint;
  v_orphans bigint;
  v_orphans_dead bigint := 0;
  v_step text := 'init';
  v_sqlstate text;
  v_msg text;
  v_detail text;
  v_hint text;
  v_ctx text;
BEGIN
  v_step := 'validate_permissions';
  IF v_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;

  SELECT cp.tenant_id
  INTO v_tenant
  FROM public.client_portfolios cp
  WHERE cp.id = p_portfolio_id;

  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF NOT (
    public.has_role(v_actor, 'super_admin')
    OR (
      public.has_role(v_actor, 'tenant_admin')
      AND public.get_user_tenant_id(v_actor) = v_tenant
    )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'admin_only');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.client_portfolios cp2
    WHERE cp2.id = p_portfolio_id AND cp2.status = 'arquivada'
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'portfolio_id', p_portfolio_id,
      'already_archived', true,
      'debts_removed', 0,
      'cases_removed', 0,
      'orphan_debtors_removed', 0
    );
  END IF;

  SELECT count(*) INTO v_debts
  FROM public.debts d
  WHERE d.tenant_id = v_tenant
    AND d.portfolio_id = p_portfolio_id
    AND d.deleted_at IS NULL;

  SELECT count(*) INTO v_cases
  FROM public.collection_cases cc
  WHERE cc.tenant_id = v_tenant
    AND cc.portfolio_id = p_portfolio_id
    AND cc.deleted_at IS NULL;

  SELECT count(*) INTO v_orphans
  FROM (
    SELECT DISTINCT u.debtor_id
    FROM (
      SELECT d2.debtor_id
      FROM public.debts d2
      WHERE d2.tenant_id = v_tenant
        AND d2.portfolio_id = p_portfolio_id
        AND d2.deleted_at IS NULL
      UNION
      SELECT cc2.debtor_id
      FROM public.collection_cases cc2
      WHERE cc2.tenant_id = v_tenant
        AND cc2.portfolio_id = p_portfolio_id
        AND cc2.deleted_at IS NULL
    ) u
  ) touched
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.debts d3
    WHERE d3.debtor_id = touched.debtor_id
      AND d3.tenant_id = v_tenant
      AND d3.deleted_at IS NULL
      AND d3.portfolio_id IS DISTINCT FROM p_portfolio_id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.collection_cases cc3
    WHERE cc3.debtor_id = touched.debtor_id
      AND cc3.tenant_id = v_tenant
      AND cc3.deleted_at IS NULL
      AND cc3.portfolio_id IS DISTINCT FROM p_portfolio_id
  );

  BEGIN
    v_step := 'close_negotiation_agreements';
    UPDATE public.negotiation_agreements na
    SET
      deleted_at = v_now,
      deleted_by = v_actor,
      updated_at = v_now
    WHERE na.tenant_id = v_tenant
      AND na.deleted_at IS NULL
      AND na.case_id IN (
        SELECT cc.id
        FROM public.collection_cases cc
        WHERE cc.tenant_id = v_tenant
          AND cc.portfolio_id = p_portfolio_id
          AND cc.deleted_at IS NULL
      );

    v_step := 'close_case_agreements';
    UPDATE public.case_agreements ca
    SET
      deleted_at = v_now,
      deleted_by = v_actor
    WHERE ca.tenant_id = v_tenant
      AND ca.deleted_at IS NULL
      AND ca.case_id IN (
        SELECT cc.id
        FROM public.collection_cases cc
        WHERE cc.tenant_id = v_tenant
          AND cc.portfolio_id = p_portfolio_id
          AND cc.deleted_at IS NULL
      );

    v_step := 'cancel_open_boletos';
    UPDATE public.boletos b
    SET
      status = 'cancelled'::public.boleto_v2_status,
      cancelled_at = v_now,
      cancelled_by = v_actor,
      cancellation_reason = 'Carteira arquivada',
      updated_at = v_now
    WHERE b.tenant_id = v_tenant
      AND b.paid_at IS NULL
      AND b.cancelled_at IS NULL
      AND b.case_id IN (
        SELECT cc.id
        FROM public.collection_cases cc
        WHERE cc.tenant_id = v_tenant
          AND cc.portfolio_id = p_portfolio_id
          AND cc.deleted_at IS NULL
      );

    v_step := 'close_ai_sessions';
    UPDATE public.ai_sessions s
    SET
      ended_at = COALESCE(s.ended_at, v_now),
      status = 'completed'::public.ai_session_status
    WHERE s.tenant_id = v_tenant
      AND s.case_id IN (
        SELECT cc.id
        FROM public.collection_cases cc
        WHERE cc.tenant_id = v_tenant
          AND cc.portfolio_id = p_portfolio_id
          AND cc.deleted_at IS NULL
      );

    v_step := 'soft_delete_collection_cases';
    UPDATE public.collection_cases cc
    SET
      deleted_at = v_now,
      deleted_by = v_actor,
      updated_at = v_now,
      stage = 'encerrado_sem_recuperacao'::public.case_stage
    WHERE cc.tenant_id = v_tenant
      AND cc.portfolio_id = p_portfolio_id
      AND cc.deleted_at IS NULL;

    v_step := 'soft_delete_debts';
    UPDATE public.debts d
    SET
      deleted_at = v_now,
      deleted_by = v_actor,
      updated_at = v_now,
      status = 'cancelada'::public.debt_status
    WHERE d.tenant_id = v_tenant
      AND d.portfolio_id = p_portfolio_id
      AND d.deleted_at IS NULL;

    v_step := 'soft_delete_orphan_debtors';
    UPDATE public.debtors db
    SET
      deleted_at = v_now,
      deleted_by = v_actor,
      updated_at = v_now
    WHERE db.tenant_id = v_tenant
      AND db.deleted_at IS NULL
      AND (
        EXISTS (
          SELECT 1
          FROM public.debts d6
          WHERE d6.debtor_id = db.id
            AND d6.tenant_id = v_tenant
            AND d6.portfolio_id = p_portfolio_id
        )
        OR EXISTS (
          SELECT 1
          FROM public.collection_cases cc6
          WHERE cc6.debtor_id = db.id
            AND cc6.tenant_id = v_tenant
            AND cc6.portfolio_id = p_portfolio_id
        )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.debts d7
        WHERE d7.debtor_id = db.id
          AND d7.tenant_id = v_tenant
          AND d7.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.collection_cases cc7
        WHERE cc7.debtor_id = db.id
          AND cc7.tenant_id = v_tenant
          AND cc7.deleted_at IS NULL
      );

    GET DIAGNOSTICS v_orphans_dead = ROW_COUNT;

    v_step := 'remove_portfolio_assignments';
    UPDATE public.portfolio_assignments pa
    SET removed_at = v_now
    WHERE pa.tenant_id = v_tenant
      AND pa.portfolio_id = p_portfolio_id
      AND pa.removed_at IS NULL;

    v_step := 'remove_import_batches';
    DELETE FROM public.import_batches ib
    WHERE ib.tenant_id = v_tenant
      AND ib.portfolio_id = p_portfolio_id;

    v_step := 'remove_portfolio_imports';
    DELETE FROM public.portfolio_imports pi
    WHERE pi.tenant_id = v_tenant
      AND pi.portfolio_id = p_portfolio_id;

    v_step := 'remove_dashboard_snapshots';
    DELETE FROM public.dashboard_snapshots ds
    WHERE ds.tenant_id = v_tenant
      AND ds.portfolio_id = p_portfolio_id;

    v_step := 'remove_mass_dispatch_logs';
    DELETE FROM public.mass_dispatch_logs mdl
    USING public.mass_dispatch_campaigns mdc
    WHERE mdl.campaign_id = mdc.id
      AND mdc.tenant_id = v_tenant
      AND mdc.portfolio_id = p_portfolio_id;

    v_step := 'remove_mass_dispatch_campaigns';
    DELETE FROM public.mass_dispatch_campaigns mdc
    WHERE mdc.tenant_id = v_tenant
      AND mdc.portfolio_id = p_portfolio_id;

    v_step := 'remove_rule_executions_for_portfolio_rules';
    DELETE FROM public.rule_executions re
    USING public.collection_rules cr
    WHERE re.rule_id = cr.id
      AND cr.tenant_id = v_tenant
      AND cr.portfolio_id = p_portfolio_id;

    v_step := 'remove_case_execution_counters_for_portfolio_rules';
    DELETE FROM public.case_execution_counters cec
    USING public.collection_rules cr
    WHERE cec.rule_id = cr.id
      AND cr.tenant_id = v_tenant
      AND cr.portfolio_id = p_portfolio_id;

    v_step := 'remove_rule_simulation_results_for_portfolio_rules';
    DELETE FROM public.rule_simulation_results rsr
    USING public.collection_rules cr
    WHERE rsr.rule_id = cr.id
      AND cr.tenant_id = v_tenant
      AND cr.portfolio_id = p_portfolio_id;

    v_step := 'remove_collection_rules';
    DELETE FROM public.collection_rules cr
    WHERE cr.tenant_id = v_tenant
      AND cr.portfolio_id = p_portfolio_id;

    v_step := 'null_wallet_refs';
    UPDATE public.api_keys k
    SET wallet_id = NULL
    WHERE k.wallet_id = p_portfolio_id;

    UPDATE public.outbound_webhook_configs owc
    SET wallet_id = NULL
    WHERE owc.wallet_id = p_portfolio_id;

    v_step := 'archive_client_portfolio';
    UPDATE public.client_portfolios cpf
    SET
      status = 'arquivada',
      updated_at = v_now
    WHERE cpf.id = p_portfolio_id
      AND cpf.tenant_id = v_tenant;

    v_step := 'write_audit_log';
    INSERT INTO public.audit_logs (
      tenant_id,
      entity_type,
      entity_id,
      action,
      action_description,
      user_id,
      actor_type,
      source,
      criticality,
      occurred_at
    )
    VALUES (
      v_tenant,
      'client_portfolio',
      p_portfolio_id,
      'portfolio.archived_safe_delete',
      format(
        'Carteira arquivada: dívidas=%s cases=%s devedores_órfãos=%s',
        v_debts::text,
        v_cases::text,
        v_orphans_dead::text
      ),
      v_actor,
      'human',
      'web_app',
      'critical',
      v_now
    );

    RETURN jsonb_build_object(
      'ok', true,
      'portfolio_id', p_portfolio_id,
      'already_archived', false,
      'debts_removed', v_debts,
      'cases_removed', v_cases,
      'orphan_debtors_removed', v_orphans_dead,
      'orphan_debtors_previewed', v_orphans
    );
  EXCEPTION
    WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS
        v_sqlstate = RETURNED_SQLSTATE,
        v_msg = MESSAGE_TEXT,
        v_detail = PG_EXCEPTION_DETAIL,
        v_hint = PG_EXCEPTION_HINT,
        v_ctx = PG_EXCEPTION_CONTEXT;
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'execute_delete_client_portfolio_failed',
        'failed_step', v_step,
        'sqlstate', v_sqlstate,
        'message', v_msg,
        'detail', v_detail,
        'hint', v_hint,
        'context', v_ctx
      );
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.execute_delete_client_portfolio(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.execute_delete_client_portfolio(uuid) TO authenticated;
