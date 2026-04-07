-- ============================================================
-- Fix: Dashboard RPCs — filtrar carteiras arquivadas e debts deletados
-- ============================================================

-- 1. get_wallet_productivity: adicionar filtro status = 'ativa'
CREATE OR REPLACE FUNCTION public.get_wallet_productivity(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  WITH latest_cases AS (
    SELECT DISTINCT ON (cc.debtor_id)
      cc.id,
      cc.debtor_id,
      cc.portfolio_id,
      cc.created_at
    FROM public.collection_cases cc
    WHERE cc.tenant_id = p_tenant_id
      AND cc.deleted_at IS NULL
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
    ORDER BY cc.debtor_id, cc.created_at DESC
  ),
  debt_totals AS (
    SELECT
      d.portfolio_id,
      sum(d.original_amount) AS total_value
    FROM public.debts d
    WHERE d.tenant_id = p_tenant_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    GROUP BY d.portfolio_id
  ),
  recovered_totals AS (
    SELECT
      lc.portfolio_id,
      sum(b.paid_value) AS recovered_value
    FROM latest_cases lc
    JOIN public.boletos b
      ON b.case_id = lc.id
    WHERE b.tenant_id = p_tenant_id
      AND b.status = 'paid'
    GROUP BY lc.portfolio_id
  )
  SELECT jsonb_agg(row_to_json(t))
    INTO result
  FROM (
    SELECT
      p.id,
      p.name,
      COALESCE((SELECT count(*) FROM latest_cases lc WHERE lc.portfolio_id = p.id), 0)::bigint AS active_cases,
      COALESCE(dt.total_value, 0)::numeric AS total_value,
      COALESCE(rt.recovered_value, 0)::numeric AS recovered_value
    FROM public.client_portfolios p
    LEFT JOIN debt_totals dt
      ON dt.portfolio_id = p.id
    LEFT JOIN recovered_totals rt
      ON rt.portfolio_id = p.id
    WHERE p.tenant_id = p_tenant_id
      AND p.status = 'ativa'
    ORDER BY active_cases DESC
  ) t;

  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- 2. get_aging_analysis: adicionar filtro deleted_at IS NULL
CREATE OR REPLACE FUNCTION public.get_aging_analysis(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT
      CASE
        WHEN d.days_overdue BETWEEN 1 AND 30 THEN '1-30'
        WHEN d.days_overdue BETWEEN 31 AND 60 THEN '31-60'
        WHEN d.days_overdue BETWEEN 61 AND 90 THEN '61-90'
        WHEN d.days_overdue BETWEEN 91 AND 180 THEN '91-180'
        WHEN d.days_overdue BETWEEN 181 AND 360 THEN '181-360'
        WHEN d.days_overdue > 360 THEN '360+'
        ELSE '0'
      END as bucket,
      count(*) as case_count,
      COALESCE(sum(d.total_amount), 0) as total_value
    FROM debts d
    WHERE d.tenant_id = p_tenant_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    GROUP BY bucket
    ORDER BY min(d.days_overdue)
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- 3. get_operational_alerts: adicionar filtro deleted_at IS NULL em cases_without_contact_7d
CREATE OR REPLACE FUNCTION public.get_operational_alerts(p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'promises_due_today', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active' AND cp.promised_date = CURRENT_DATE),
    'promises_overdue', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active' AND cp.promised_date < CURRENT_DATE),
    'boletos_due_today', (SELECT count(*) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status IN ('sent', 'issued') AND b.due_date = CURRENT_DATE),
    'boletos_overdue_recent', (SELECT count(*) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'overdue' AND b.overdue_days <= 7),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'urgent_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending' AND ar.deadline_at < now() + interval '12 hours'),
    'overdue_tasks', (SELECT count(*) FROM case_tasks ct WHERE ct.tenant_id = p_tenant_id AND ct.status = 'open' AND ct.due_at < now()),
    'cases_without_contact_7d', (
      SELECT count(*) FROM collection_cases cc
      WHERE cc.tenant_id = p_tenant_id
        AND cc.deleted_at IS NULL
        AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
        AND cc.last_contact_at < now() - interval '7 days'
    )
  ) INTO result;
  RETURN result;
END;
$function$;
