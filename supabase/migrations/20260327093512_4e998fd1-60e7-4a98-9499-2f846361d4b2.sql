-- Fix get_executive_summary: debts has no case_id, use debtor_id to join; status 'paga' not 'quitada'
CREATE OR REPLACE FUNCTION public.get_executive_summary(p_tenant_id uuid, p_date_from timestamp with time zone DEFAULT (now() - '30 days'::interval), p_date_to timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'total_portfolio_value', COALESCE((SELECT sum(d.total_amount) FROM debts d WHERE d.tenant_id = p_tenant_id AND d.status != 'paga'), 0),
    'total_recovered', COALESCE((SELECT sum(b.paid_value) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'paid' AND b.paid_at BETWEEN p_date_from AND p_date_to), 0),
    'active_cases', (SELECT count(*) FROM collection_cases cc WHERE cc.tenant_id = p_tenant_id AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')),
    'active_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'),
    'active_agreements_value', COALESCE((SELECT sum(ca.total_value) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'), 0),
    'broken_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'broken' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'completed_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'completed' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'active_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'),
    'active_promises_value', COALESCE((SELECT sum(cp.promised_value) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'), 0),
    'broken_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'broken' AND cp.created_at BETWEEN p_date_from AND p_date_to),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'today_contacts', (SELECT count(*) FROM case_contacts cc2 WHERE cc2.tenant_id = p_tenant_id AND cc2.contacted_at::date = CURRENT_DATE)
  ) INTO result;
  RETURN result;
END;
$function$;

-- Fix get_recovery_funnel: debts has no case_id, join via debtor_id
CREATE OR REPLACE FUNCTION public.get_recovery_funnel(p_tenant_id uuid)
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
    SELECT cc.stage, count(*) as case_count,
      COALESCE(cc_agg.total_value, 0) as total_value
    FROM collection_cases cc
    LEFT JOIN LATERAL (
      SELECT COALESCE(sum(d.total_amount), 0) as total_value
      FROM debts d WHERE d.debtor_id = cc.debtor_id AND d.tenant_id = p_tenant_id
    ) cc_agg ON true
    WHERE cc.tenant_id = p_tenant_id
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')
    GROUP BY cc.stage
    ORDER BY count(*) DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- Fix get_aging_analysis: use 'paga' instead of 'quitada'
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
    WHERE d.tenant_id = p_tenant_id AND d.status != 'paga'
    GROUP BY bucket
    ORDER BY min(d.days_overdue)
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- Fix get_wallet_productivity: debts has no case_id, join via debtor_id through collection_cases
CREATE OR REPLACE FUNCTION public.get_wallet_productivity(p_tenant_id uuid)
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
    SELECT p.id, p.name,
      (SELECT count(*) FROM collection_cases cc WHERE cc.portfolio_id = p.id AND cc.tenant_id = p_tenant_id) as active_cases,
      COALESCE((SELECT sum(d2.total_amount) FROM debts d2 WHERE d2.portfolio_id = p.id AND d2.tenant_id = p_tenant_id), 0) as total_value,
      COALESCE((SELECT sum(b.paid_value) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'paid'
        AND b.case_id IN (SELECT cc3.id FROM collection_cases cc3 WHERE cc3.portfolio_id = p.id AND cc3.tenant_id = p_tenant_id)
      ), 0) as recovered_value
    FROM portfolios p
    WHERE p.tenant_id = p_tenant_id AND p.deleted_at IS NULL
    ORDER BY active_cases DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$