-- Canonical wallet table is client_portfolios. Repoint debts and collection_cases
-- so imports from the UI (which pass client_portfolios.id) satisfy FK constraints.

ALTER TABLE public.debts
  DROP CONSTRAINT IF EXISTS debts_portfolio_id_fkey;

ALTER TABLE public.collection_cases
  DROP CONSTRAINT IF EXISTS collection_cases_portfolio_id_fkey;

UPDATE public.debts d
SET portfolio_id = NULL
WHERE d.portfolio_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.client_portfolios c WHERE c.id = d.portfolio_id
  );

UPDATE public.collection_cases cc
SET portfolio_id = NULL
WHERE cc.portfolio_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.client_portfolios c WHERE c.id = cc.portfolio_id
  );

ALTER TABLE public.debts
  ADD CONSTRAINT debts_portfolio_id_fkey
  FOREIGN KEY (portfolio_id) REFERENCES public.client_portfolios(id) ON DELETE SET NULL;

ALTER TABLE public.collection_cases
  ADD CONSTRAINT collection_cases_portfolio_id_fkey
  FOREIGN KEY (portfolio_id) REFERENCES public.client_portfolios(id) ON DELETE SET NULL;
