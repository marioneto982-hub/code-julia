CREATE OR REPLACE FUNCTION public.list_debtors_with_debt_totals(
  p_tenant_id uuid,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0,
  p_search text DEFAULT NULL
)
RETURNS TABLE(
  id uuid, name text, document_type text, document_number text,
  phone_primary text, email text, address_city text, address_state text,
  contact_score integer, tags text[], created_at timestamptz,
  total_principal numeric(15,2), total_with_interest numeric(15,2)
)
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
  SELECT
    d.id, d.name, d.document_type::text, d.document_number,
    d.phone_primary, d.email, d.address_city, d.address_state,
    d.contact_score, d.tags, d.created_at,
    COALESCE(agg.total_principal, case_agg.case_original, 0)::numeric(15,2) AS total_principal,
    COALESCE(agg.total_with_interest, case_agg.case_total, 0)::numeric(15,2) AS total_with_interest
  FROM public.debtors d
  LEFT JOIN (
    SELECT debtor_id,
      sum(dt.original_amount)::numeric(15,2) AS total_principal,
      sum(dt.total_amount)::numeric(15,2) AS total_with_interest
    FROM public.debts dt
    WHERE dt.tenant_id = p_tenant_id
      AND dt.deleted_at IS NULL
      AND dt.status NOT IN ('paga', 'cancelada', 'prescrita')
    GROUP BY dt.debtor_id
  ) agg ON agg.debtor_id = d.id
  LEFT JOIN (
    SELECT debtor_id,
      sum(cc.total_original_value)::numeric(15,2) AS case_original,
      sum(cc.total_debt)::numeric(15,2) AS case_total
    FROM public.collection_cases cc
    WHERE cc.tenant_id = p_tenant_id AND cc.deleted_at IS NULL
    GROUP BY cc.debtor_id
  ) case_agg ON case_agg.debtor_id = d.id
  WHERE d.tenant_id = p_tenant_id
    AND d.deleted_at IS NULL
    AND (
      p_search IS NULL OR trim(p_search) = ''
      OR d.name ILIKE '%' || p_search || '%'
      OR d.document_number ILIKE '%' || replace(replace(p_search, '.', ''), '-', '') || '%'
      OR d.phone_primary ILIKE '%' || p_search || '%'
      OR d.email ILIKE '%' || p_search || '%'
    )
  ORDER BY d.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 2000)
  OFFSET GREATEST(p_offset, 0);
$$;
