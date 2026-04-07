-- Fix: collection_cases.total_debt deve somar total_amount (original + juros + multa),
-- não original_amount. Corrige ambos: a RPC e o trigger.

-- 1. Corrigir RPC recalculate_case_total_debt
CREATE OR REPLACE FUNCTION public.recalculate_case_total_debt(p_case_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE public.collection_cases
  SET total_debt = (
    SELECT COALESCE(SUM(d.total_amount), 0)
    FROM public.debts d
    WHERE d.debtor_id = collection_cases.debtor_id
      AND d.portfolio_id IS NOT DISTINCT FROM collection_cases.portfolio_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
  )
  WHERE id = p_case_id;
$$;

-- 2. Corrigir trigger fn_debt_recalc_case_totals
CREATE OR REPLACE FUNCTION public.fn_debt_recalc_case_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  p_new uuid := NEW.portfolio_id;
  p_old uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    p_old := OLD.portfolio_id;
  ELSE
    p_old := NULL;
  END IF;

  UPDATE public.collection_cases cc
  SET total_debt = (
    SELECT COALESCE(SUM(d.total_amount), 0)
    FROM public.debts d
    WHERE d.debtor_id = cc.debtor_id
      AND d.portfolio_id IS NOT DISTINCT FROM cc.portfolio_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
  )
  WHERE cc.deleted_at IS NULL
    AND cc.debtor_id = NEW.debtor_id
    AND cc.portfolio_id IS NOT DISTINCT FROM NEW.portfolio_id;

  IF p_old IS NOT NULL AND p_old IS DISTINCT FROM p_new THEN
    PERFORM public.recalculate_portfolio_metrics(p_old);
  END IF;
  IF p_new IS NOT NULL THEN
    PERFORM public.recalculate_portfolio_metrics(p_new);
  ELSIF p_old IS NOT NULL THEN
    PERFORM public.recalculate_portfolio_metrics(p_old);
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Recalcular todos os casos existentes
UPDATE public.collection_cases cc
SET total_debt = (
  SELECT COALESCE(SUM(d.total_amount), 0)
  FROM public.debts d
  WHERE d.debtor_id = cc.debtor_id
    AND d.portfolio_id IS NOT DISTINCT FROM cc.portfolio_id
    AND d.deleted_at IS NULL
    AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
)
WHERE cc.deleted_at IS NULL;
