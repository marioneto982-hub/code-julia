-- Exclusão segura de carteira (client_portfolios): escopo transacional via RPC,
-- soft-delete em dívidas/cases/devedores órfãos, arquivamento da carteira.

CREATE OR REPLACE FUNCTION public.preview_delete_client_portfolio(p_portfolio_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid;
  v_debts bigint;
  v_cases bigint;
  v_orphans bigint;
BEGIN
  SELECT cp.tenant_id
  INTO v_tenant
  FROM public.client_portfolios cp
  WHERE cp.id = p_portfolio_id;

  IF v_tenant IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'super_admin')
    OR public.get_user_tenant_id(auth.uid()) = v_tenant
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.client_portfolios cp2
    WHERE cp2.id = p_portfolio_id AND cp2.status = 'arquivada'
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'portfolio_id', p_portfolio_id,
      'already_archived', true,
      'debts_to_remove', 0,
      'cases_to_remove', 0,
      'orphan_debtors', 0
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

  RETURN jsonb_build_object(
    'ok', true,
    'portfolio_id', p_portfolio_id,
    'already_archived', false,
    'debts_to_remove', v_debts,
    'cases_to_remove', v_cases,
    'orphan_debtors', v_orphans
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_delete_client_portfolio(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.preview_delete_client_portfolio(uuid) TO authenticated;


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
BEGIN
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

  UPDATE public.ai_sessions s
  SET
    ended_at = coalesce(s.ended_at, v_now),
    status = 'completed'::public.ai_session_status
  WHERE s.tenant_id = v_tenant
    AND s.case_id IN (
      SELECT cc.id
      FROM public.collection_cases cc
      WHERE cc.tenant_id = v_tenant
        AND cc.portfolio_id = p_portfolio_id
        AND cc.deleted_at IS NULL
    );

  UPDATE public.collection_cases cc
  SET
    deleted_at = v_now,
    deleted_by = v_actor,
    updated_at = v_now,
    stage = 'encerrado_sem_recuperacao'::public.case_stage
  WHERE cc.tenant_id = v_tenant
    AND cc.portfolio_id = p_portfolio_id
    AND cc.deleted_at IS NULL;

  UPDATE public.debts d
  SET
    deleted_at = v_now,
    deleted_by = v_actor,
    updated_at = v_now,
    status = 'cancelada'::public.debt_status
  WHERE d.tenant_id = v_tenant
    AND d.portfolio_id = p_portfolio_id
    AND d.deleted_at IS NULL;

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

  UPDATE public.portfolio_assignments pa
  SET removed_at = v_now
  WHERE pa.tenant_id = v_tenant
    AND pa.portfolio_id = p_portfolio_id
    AND pa.removed_at IS NULL;

  DELETE FROM public.import_batches ib
  WHERE ib.tenant_id = v_tenant
    AND ib.portfolio_id = p_portfolio_id;

  DELETE FROM public.portfolio_imports pi
  WHERE pi.tenant_id = v_tenant
    AND pi.portfolio_id = p_portfolio_id;

  DELETE FROM public.dashboard_snapshots ds
  WHERE ds.tenant_id = v_tenant
    AND ds.portfolio_id = p_portfolio_id;

  DELETE FROM public.mass_dispatch_campaigns mdc
  WHERE mdc.tenant_id = v_tenant
    AND mdc.portfolio_id = p_portfolio_id;

  DELETE FROM public.collection_rules cr
  WHERE cr.tenant_id = v_tenant
    AND cr.portfolio_id = p_portfolio_id;

  UPDATE public.api_keys k
  SET wallet_id = NULL
  WHERE k.wallet_id = p_portfolio_id;

  UPDATE public.outbound_webhook_configs owc
  SET wallet_id = NULL
  WHERE owc.wallet_id = p_portfolio_id;

  UPDATE public.client_portfolios cpf
  SET
    status = 'arquivada',
    updated_at = v_now
  WHERE cpf.id = p_portfolio_id
    AND cpf.tenant_id = v_tenant;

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
END;
$$;

REVOKE ALL ON FUNCTION public.execute_delete_client_portfolio(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.execute_delete_client_portfolio(uuid) TO authenticated;
