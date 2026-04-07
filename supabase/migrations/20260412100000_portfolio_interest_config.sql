-- ============================================================
-- Configuração de juros por carteira + cálculo automático
-- ============================================================

-- 1. Adicionar multa_percentual (juros_diario e carencia_dias já existem)
ALTER TABLE public.client_portfolios
  ADD COLUMN IF NOT EXISTS multa_percentual NUMERIC(8,4) DEFAULT 0;

COMMENT ON COLUMN public.client_portfolios.juros_diario IS 'Juros diário em % (ex: 0.40 = 0,40% ao dia)';
COMMENT ON COLUMN public.client_portfolios.carencia_dias IS 'Dias de carência antes de cobrar juros';
COMMENT ON COLUMN public.client_portfolios.multa_percentual IS 'Multa única em % aplicada quando há atraso (ex: 2 = 2%)';

-- Atualizar Iturama com multa 2%
UPDATE public.client_portfolios
SET multa_percentual = 2.0
WHERE id = '45218d01-eb19-4db5-a268-76720a99f3b8';

-- 2. Função pura de cálculo (IMMUTABLE para uso em índices e queries)
CREATE OR REPLACE FUNCTION public.calculate_debt_total(
  p_original_amount NUMERIC,
  p_days_overdue INTEGER,
  p_daily_interest_rate NUMERIC,
  p_grace_days INTEGER,
  p_penalty_rate NUMERIC
) RETURNS NUMERIC AS $$
DECLARE
  effective_days INTEGER;
  interest NUMERIC;
  penalty NUMERIC;
BEGIN
  effective_days := GREATEST(0, COALESCE(p_days_overdue, 0) - COALESCE(p_grace_days, 0));

  -- Juros simples: valor * taxa/100 * dias_efetivos
  interest := COALESCE(p_original_amount, 0) * (COALESCE(p_daily_interest_rate, 0) / 100.0) * effective_days;

  -- Multa única se há atraso além da carência
  penalty := CASE WHEN COALESCE(p_days_overdue, 0) > COALESCE(p_grace_days, 0)
    THEN COALESCE(p_original_amount, 0) * (COALESCE(p_penalty_rate, 0) / 100.0)
    ELSE 0
  END;

  RETURN ROUND(COALESCE(p_original_amount, 0) + interest + penalty, 2);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 3. Trigger que recalcula total_amount automaticamente
CREATE OR REPLACE FUNCTION public.fn_recalculate_debt_total()
RETURNS TRIGGER AS $$
DECLARE
  v_daily_rate NUMERIC;
  v_grace_days INTEGER;
  v_penalty_rate NUMERIC;
BEGIN
  -- Buscar taxas da carteira
  SELECT
    COALESCE(cp.juros_diario, 0),
    COALESCE(cp.carencia_dias, 0),
    COALESCE(cp.multa_percentual, 0)
  INTO v_daily_rate, v_grace_days, v_penalty_rate
  FROM public.client_portfolios cp
  WHERE cp.id = NEW.portfolio_id;

  -- Recalcular somente se carteira tem juros configurados
  IF COALESCE(v_daily_rate, 0) > 0 THEN
    NEW.total_amount := public.calculate_debt_total(
      NEW.original_amount,
      COALESCE(NEW.days_overdue, 0),
      v_daily_rate,
      v_grace_days,
      v_penalty_rate
    );
    NEW.interest_amount := NEW.total_amount - NEW.original_amount
      - CASE WHEN COALESCE(NEW.days_overdue, 0) > v_grace_days
          THEN NEW.original_amount * (v_penalty_rate / 100.0)
          ELSE 0 END;
    NEW.penalty_amount := CASE WHEN COALESCE(NEW.days_overdue, 0) > v_grace_days
      THEN ROUND(NEW.original_amount * (v_penalty_rate / 100.0), 2)
      ELSE 0 END;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Aplicar trigger em INSERT e UPDATE de days_overdue ou original_amount
DROP TRIGGER IF EXISTS trg_recalculate_debt_total ON public.debts;
CREATE TRIGGER trg_recalculate_debt_total
  BEFORE INSERT OR UPDATE OF days_overdue, original_amount
  ON public.debts
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_recalculate_debt_total();
