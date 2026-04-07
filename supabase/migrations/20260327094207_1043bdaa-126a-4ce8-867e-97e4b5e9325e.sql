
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
      COALESCE(SUM(cc_agg.total_value), 0) as total_value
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
