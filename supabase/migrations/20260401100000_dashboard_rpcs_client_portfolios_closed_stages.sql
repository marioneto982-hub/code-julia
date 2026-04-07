-- Alinha RPCs do dashboard com client_portfolios e estágios de caso encerrado
-- (encerrado_com_recuperacao estava ausente; get_wallet_productivity lia public.portfolios).

CREATE OR REPLACE FUNCTION public.get_executive_summary(
  p_tenant_id uuid,
  p_date_from timestamptz DEFAULT (now() - interval '30 days'),
  p_date_to timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'total_portfolio_value',
      COALESCE((
        SELECT sum(d.original_amount)
        FROM public.debts d
        WHERE d.tenant_id = p_tenant_id
          AND d.deleted_at IS NULL
          AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
      ), 0),
    'total_recovered',
      COALESCE((
        SELECT sum(b.paid_value)
        FROM public.boletos b
        WHERE b.tenant_id = p_tenant_id
          AND b.status = 'paid'
          AND b.paid_at BETWEEN p_date_from AND p_date_to
      ), 0),
    'active_cases',
      COALESCE((
        SELECT count(DISTINCT cc.debtor_id)
        FROM public.collection_cases cc
        WHERE cc.tenant_id = p_tenant_id
          AND cc.deleted_at IS NULL
          AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
      ), 0),
    'active_agreements',
      (SELECT count(*) FROM public.case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'),
    'active_agreements_value',
      COALESCE((SELECT sum(ca.total_value) FROM public.case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'), 0),
    'broken_agreements',
      (SELECT count(*) FROM public.case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'broken' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'completed_agreements',
      (SELECT count(*) FROM public.case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'completed' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'active_promises',
      (SELECT count(*) FROM public.case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'),
    'active_promises_value',
      COALESCE((SELECT sum(cp.promised_value) FROM public.case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'), 0),
    'broken_promises',
      (SELECT count(*) FROM public.case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'broken' AND cp.created_at BETWEEN p_date_from AND p_date_to),
    'pending_approvals',
      (SELECT count(*) FROM public.approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'today_contacts',
      (SELECT count(*) FROM public.case_contacts cc2 WHERE cc2.tenant_id = p_tenant_id AND cc2.contacted_at::date = CURRENT_DATE)
  ) INTO result;

  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_recovery_funnel(p_tenant_id uuid)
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
      cc.debtor_id,
      cc.stage,
      cc.created_at
    FROM public.collection_cases cc
    WHERE cc.tenant_id = p_tenant_id
      AND cc.deleted_at IS NULL
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
    ORDER BY cc.debtor_id, cc.created_at DESC
  ),
  debt_totals AS (
    SELECT
      d.debtor_id,
      sum(d.original_amount) AS total_value
    FROM public.debts d
    WHERE d.tenant_id = p_tenant_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    GROUP BY d.debtor_id
  )
  SELECT jsonb_agg(row_to_json(t))
    INTO result
  FROM (
    SELECT
      lc.stage,
      count(*)::bigint AS case_count,
      COALESCE(sum(dt.total_value), 0)::numeric AS total_value
    FROM latest_cases lc
    LEFT JOIN debt_totals dt
      ON dt.debtor_id = lc.debtor_id
    GROUP BY lc.stage
    ORDER BY count(*) DESC
  ) t;

  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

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
    ORDER BY active_cases DESC
  ) t;

  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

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
        AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
        AND cc.last_contact_at < now() - interval '7 days'
    )
  ) INTO result;
  RETURN result;
END;
$function$;
