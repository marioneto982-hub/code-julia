-- RecuperaCRM: colunas de reconciliação em import_batches.
-- Funções RPC (list_debtors_with_debt_totals, get_portfolio_metrics, etc.) estão em
-- 20260403120000_fix_rpc_signatures_after_partial_apply.sql para permitir DROP/CREATE
-- quando o tipo de retorno de uma função já existente diverge no remoto.

ALTER TABLE public.import_batches
  ADD COLUMN IF NOT EXISTS reconciliation_expected jsonb,
  ADD COLUMN IF NOT EXISTS reconciliation_result jsonb;

COMMENT ON COLUMN public.import_batches.reconciliation_expected IS 'Metas da planilha (debt_count, debtor_count, sum_original) enviadas pelo cliente no primeiro lote.';
COMMENT ON COLUMN public.import_batches.reconciliation_result IS 'Resultado da verificação no finalize (ok, actual, expected, errors).';
