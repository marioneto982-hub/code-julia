-- Alinha preview_delete_client_portfolio com execute_delete_client_portfolio:
-- apenas super_admin ou tenant_admin do mesmo tenant podem ver impacto da exclusão.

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
    OR (
      public.has_role(auth.uid(), 'tenant_admin')
      AND public.get_user_tenant_id(auth.uid()) = v_tenant
    )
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
