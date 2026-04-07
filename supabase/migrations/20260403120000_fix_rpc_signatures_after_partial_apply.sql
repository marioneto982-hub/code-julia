-- Corrige aplicação parcial de 20260402140000 (PostgreSQL não permite OR REPLACE com OUT diferente).

DROP FUNCTION IF EXISTS public.import_batch_debt_stats(uuid, text);
DROP FUNCTION IF EXISTS public.list_executive_portfolio_cards(uuid);
DROP FUNCTION IF EXISTS public.get_portfolio_metrics(uuid, uuid);
DROP FUNCTION IF EXISTS public.list_debtors_with_debt_totals(uuid, int, int, text);
DROP FUNCTION IF EXISTS public.sync_collection_case_totals_from_debts(uuid);

-- Colunas de reconciliação (idempotente)
ALTER TABLE public.import_batches
  ADD COLUMN IF NOT EXISTS reconciliation_expected jsonb,
  ADD COLUMN IF NOT EXISTS reconciliation_result jsonb;

CREATE OR REPLACE FUNCTION public.sync_collection_case_totals_from_debts(p_case_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_debtor uuid;
  v_tenant uuid;
  v_portfolio uuid;
  v_cnt int;
  v_tot numeric(15,2);
BEGIN
  SELECT debtor_id, tenant_id, portfolio_id
  INTO v_debtor, v_tenant, v_portfolio
  FROM public.collection_cases
  WHERE id = p_case_id AND deleted_at IS NULL;

  IF v_debtor IS NULL THEN
    RETURN;
  END IF;

  SELECT
    count(*)::int,
    COALESCE(sum(d.total_amount), 0)::numeric(15,2)
  INTO v_cnt, v_tot
  FROM public.debts d
  WHERE d.tenant_id = v_tenant
    AND d.debtor_id = v_debtor
    AND d.deleted_at IS NULL
    AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    AND (d.portfolio_id IS NOT DISTINCT FROM v_portfolio);

  UPDATE public.collection_cases
  SET
    debts_count = COALESCE(v_cnt, 0),
    total_debt = COALESCE(v_tot, 0),
    updated_at = now()
  WHERE id = p_case_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_collection_case_totals_from_debts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_collection_case_totals_from_debts(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.list_debtors_with_debt_totals(
  p_tenant_id uuid,
  p_limit int DEFAULT 500,
  p_offset int DEFAULT 0,
  p_search text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  name text,
  document_type text,
  document_number text,
  phone_primary text,
  email text,
  address_city text,
  address_state text,
  contact_score int,
  tags text[],
  created_at timestamptz,
  total_principal numeric,
  total_with_interest numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    d.id,
    d.name,
    d.document_type::text,
    d.document_number,
    d.phone_primary,
    d.email,
    d.address_city,
    d.address_state,
    d.contact_score,
    d.tags,
    d.created_at,
    COALESCE(agg.total_principal, 0)::numeric(15,2) AS total_principal,
    COALESCE(agg.total_with_interest, 0)::numeric(15,2) AS total_with_interest
  FROM public.debtors d
  LEFT JOIN (
    SELECT
      debtor_id,
      sum(dt.original_amount)::numeric(15,2) AS total_principal,
      sum(dt.total_amount)::numeric(15,2) AS total_with_interest
    FROM public.debts dt
    WHERE dt.tenant_id = p_tenant_id
      AND dt.deleted_at IS NULL
      AND dt.status NOT IN ('paga', 'cancelada', 'prescrita')
    GROUP BY dt.debtor_id
  ) agg ON agg.debtor_id = d.id
  WHERE d.tenant_id = p_tenant_id
    AND d.deleted_at IS NULL
    AND (
      p_search IS NULL
      OR trim(p_search) = ''
      OR d.name ILIKE '%' || p_search || '%'
      OR d.document_number ILIKE '%' || replace(replace(p_search, '.', ''), '-', '') || '%'
      OR d.phone_primary ILIKE '%' || p_search || '%'
      OR d.email ILIKE '%' || p_search || '%'
    )
  ORDER BY d.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 2000)
  OFFSET GREATEST(p_offset, 0);
$$;

REVOKE ALL ON FUNCTION public.list_debtors_with_debt_totals(uuid, int, int, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_debtors_with_debt_totals(uuid, int, int, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_debtors_with_debt_totals(uuid, int, int, text) TO service_role;

CREATE OR REPLACE FUNCTION public.get_portfolio_metrics(
  p_tenant_id uuid,
  p_portfolio_id uuid DEFAULT NULL
)
RETURNS TABLE (
  valor_principal numeric,
  valor_com_juros numeric,
  media_atraso numeric,
  total_devedores bigint,
  total_dividas bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    COALESCE(sum(d.original_amount), 0)::numeric(15,2) AS valor_principal,
    COALESCE(sum(d.total_amount), 0)::numeric(15,2) AS valor_com_juros,
    COALESCE(
      CASE WHEN sum(d.original_amount) > 0 THEN
        sum(d.days_overdue::numeric * d.original_amount) / nullif(sum(d.original_amount), 0)
      ELSE 0 END,
      0
    )::numeric AS media_atraso,
    count(DISTINCT d.debtor_id)::bigint AS total_devedores,
    count(*)::bigint AS total_dividas
  FROM public.debts d
  WHERE d.tenant_id = p_tenant_id
    AND d.deleted_at IS NULL
    AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    AND (p_portfolio_id IS NULL OR d.portfolio_id = p_portfolio_id);
$$;

REVOKE ALL ON FUNCTION public.get_portfolio_metrics(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_portfolio_metrics(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_portfolio_metrics(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.list_executive_portfolio_cards(p_tenant_id uuid)
RETURNS TABLE (
  portfolio_id uuid,
  portfolio_name text,
  valor_principal numeric,
  valor_com_juros numeric,
  qtd_devedores bigint,
  contratos_fechados bigint,
  clientes_ia_negociados bigint,
  clientes_operador_fechados bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    cp.id,
    cp.name,
    COALESCE(sums.principal, 0)::numeric(15,2),
    COALESCE(sums.tot, 0)::numeric(15,2),
    COALESCE(sums.ndev, 0)::bigint,
    COALESCE(closed.cnt, 0)::bigint,
    COALESCE(ai_n.ndev, 0)::bigint,
    COALESCE(op_n.cnt, 0)::bigint
  FROM public.client_portfolios cp
  LEFT JOIN (
    SELECT
      d.portfolio_id AS pid,
      sum(d.original_amount)::numeric(15,2) AS principal,
      sum(d.total_amount)::numeric(15,2) AS tot,
      count(DISTINCT d.debtor_id)::bigint AS ndev
    FROM public.debts d
    WHERE d.tenant_id = p_tenant_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    GROUP BY d.portfolio_id
  ) sums ON sums.pid = cp.id
  LEFT JOIN (
    SELECT cc.portfolio_id AS pid, count(*)::bigint AS cnt
    FROM public.collection_cases cc
    WHERE cc.tenant_id = p_tenant_id
      AND cc.deleted_at IS NULL
      AND cc.stage IN ('encerrado', 'encerrado_com_recuperacao', 'encerrado_sem_recuperacao')
    GROUP BY cc.portfolio_id
  ) closed ON closed.pid = cp.id
  LEFT JOIN (
    SELECT cc.portfolio_id AS pid, count(DISTINCT cc.debtor_id)::bigint AS ndev
    FROM public.ai_sessions s
    INNER JOIN public.collection_cases cc
      ON cc.id = s.case_id AND cc.tenant_id = s.tenant_id
    WHERE s.tenant_id = p_tenant_id
    GROUP BY cc.portfolio_id
  ) ai_n ON ai_n.pid = cp.id
  LEFT JOIN (
    SELECT cc.portfolio_id AS pid, count(*)::bigint AS cnt
    FROM public.collection_cases cc
    WHERE cc.tenant_id = p_tenant_id
      AND cc.deleted_at IS NULL
      AND cc.stage = 'encerrado_com_recuperacao'
      AND cc.assigned_type = 'human'
    GROUP BY cc.portfolio_id
  ) op_n ON op_n.pid = cp.id
  WHERE cp.tenant_id = p_tenant_id
    AND cp.status = 'ativa'
  ORDER BY cp.name;
$$;

REVOKE ALL ON FUNCTION public.list_executive_portfolio_cards(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_executive_portfolio_cards(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_executive_portfolio_cards(uuid) TO service_role;

CREATE INDEX IF NOT EXISTS idx_debts_tenant_portfolio_active
  ON public.debts (tenant_id, portfolio_id)
  WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.import_batch_debt_stats(p_tenant_id uuid, p_import_batch_id text)
RETURNS TABLE (
  debt_count bigint,
  distinct_debtors bigint,
  sum_original numeric,
  debtor_ids uuid[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    count(*)::bigint,
    count(DISTINCT d.debtor_id)::bigint,
    COALESCE(sum(d.original_amount), 0)::numeric(15,2),
    coalesce(
      array_agg(DISTINCT d.debtor_id) FILTER (WHERE d.debtor_id IS NOT NULL),
      ARRAY[]::uuid[]
    )
  FROM public.debts d
  WHERE d.tenant_id = p_tenant_id
    AND d.deleted_at IS NULL
    AND (d.metadata ->> 'import_batch_id') = p_import_batch_id;
$$;

REVOKE ALL ON FUNCTION public.import_batch_debt_stats(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_batch_debt_stats(uuid, text) TO service_role;
