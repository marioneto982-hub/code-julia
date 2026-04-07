-- Fix get_promises_due_today: collection_cases has no debtor_name/case_number, join debtors
CREATE OR REPLACE FUNCTION public.get_promises_due_today(p_tenant_id uuid)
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
    SELECT cp.id, cp.case_id, cp.promised_value, cp.promised_date, cp.status,
      db.name as debtor_name,
      cc.id::text as case_number,
      CASE WHEN cp.promised_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM case_promises cp
    JOIN collection_cases cc ON cc.id = cp.case_id
    JOIN debtors db ON db.id = cc.debtor_id
    WHERE cp.tenant_id = p_tenant_id
      AND cp.status = 'active'
      AND cp.promised_date <= CURRENT_DATE
    ORDER BY cp.promised_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$;

-- Fix get_boletos_due_today: collection_cases has no debtor_name/case_number, join debtors
CREATE OR REPLACE FUNCTION public.get_boletos_due_today(p_tenant_id uuid)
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
    SELECT b.id, b.boleto_number, b.case_id, b.value, b.due_date, b.status, b.sent_via,
      b.alert_sent_due_day,
      db.name as debtor_name, cc.id::text as case_number,
      CASE WHEN b.due_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM boletos b
    JOIN collection_cases cc ON cc.id = b.case_id
    JOIN debtors db ON db.id = cc.debtor_id
    WHERE b.tenant_id = p_tenant_id
      AND b.status IN ('sent', 'issued', 'overdue')
      AND b.due_date <= CURRENT_DATE + interval '1 day'
    ORDER BY b.due_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$function$