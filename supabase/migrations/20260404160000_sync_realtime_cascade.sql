-- Sincronização: totais de caso ao inserir/atualizar dívida, métricas de carteira,
-- Realtime em client_portfolios. Complementa 20260411100000_cascade_soft_delete.sql (cascade soft-delete).
-- Colunas cached_* em client_portfolios: materialização opcional para UI; RPCs do dashboard podem continuar sendo fonte de verdade.

-- ─── 1. Garantir função de recálculo por caso (idempotente com migration posterior) ───
CREATE OR REPLACE FUNCTION public.recalculate_case_total_debt(p_case_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE public.collection_cases
  SET total_debt = (
    SELECT COALESCE(SUM(d.original_amount), 0)
    FROM public.debts d
    WHERE d.debtor_id = collection_cases.debtor_id
      AND d.portfolio_id IS NOT DISTINCT FROM collection_cases.portfolio_id
      AND d.deleted_at IS NULL
      AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
  )
  WHERE id = p_case_id;
$$;

-- ─── 2. Colunas de cache na carteira (métricas denormalizadas) ───
ALTER TABLE public.client_portfolios
  ADD COLUMN IF NOT EXISTS cached_open_debt numeric(15,2),
  ADD COLUMN IF NOT EXISTS cached_active_cases integer;

COMMENT ON COLUMN public.client_portfolios.cached_open_debt IS 'Soma original_amount de dívidas abertas do portfolio (cache; recalculado por trigger/RPC).';
COMMENT ON COLUMN public.client_portfolios.cached_active_cases IS 'Contagem de casos ativos (deleted_at IS NULL) no portfolio.';

-- ─── 3. Recalcular métricas de uma carteira ───
CREATE OR REPLACE FUNCTION public.recalculate_portfolio_metrics(p_portfolio_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF p_portfolio_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.client_portfolios cp
  SET
    cached_open_debt = COALESCE((
      SELECT SUM(d.original_amount)
      FROM public.debts d
      WHERE d.portfolio_id = p_portfolio_id
        AND d.deleted_at IS NULL
        AND d.status NOT IN ('paga', 'cancelada', 'prescrita')
    ), 0),
    cached_active_cases = (
      SELECT COUNT(*)::integer
      FROM public.collection_cases cc
      WHERE cc.portfolio_id = p_portfolio_id
        AND cc.deleted_at IS NULL
    ),
    updated_at = now()
  WHERE cp.id = p_portfolio_id;
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_portfolio_metrics(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recalculate_portfolio_metrics(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.recalculate_portfolio_metrics(uuid) TO authenticated;

-- ─── 4. Após INSERT/UPDATE em debts: atualiza total_debt dos casos do par devedor+carteira e cache da carteira ───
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
    SELECT COALESCE(SUM(d.original_amount), 0)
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

DROP TRIGGER IF EXISTS trg_debt_recalc_case_totals ON public.debts;
CREATE TRIGGER trg_debt_recalc_case_totals
  AFTER INSERT OR UPDATE OF original_amount, total_amount, status, deleted_at, portfolio_id, debtor_id
  ON public.debts
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_debt_recalc_case_totals();

-- ─── 5. Após soft-delete de caso: atualiza cache da carteira ───
CREATE OR REPLACE FUNCTION public.fn_case_deleted_refresh_portfolio_metrics()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF OLD.deleted_at IS NULL
     AND NEW.deleted_at IS NOT NULL
     AND NEW.portfolio_id IS NOT NULL THEN
    PERFORM public.recalculate_portfolio_metrics(NEW.portfolio_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_case_deleted_refresh_portfolio ON public.collection_cases;
CREATE TRIGGER trg_case_deleted_refresh_portfolio
  AFTER UPDATE OF deleted_at ON public.collection_cases
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_case_deleted_refresh_portfolio_metrics();

-- ─── 6. Realtime: client_portfolios (PortfolioDetail / listas de carteiras) ───
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'client_portfolios'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.client_portfolios;
  END IF;
END;
$$;

ALTER TABLE public.client_portfolios REPLICA IDENTITY FULL;
