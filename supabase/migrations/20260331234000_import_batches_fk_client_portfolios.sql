-- Wizard/API gravam portfolio_id de client_portfolios; a FK antiga apontava para public.portfolios.

ALTER TABLE public.import_batches
  DROP CONSTRAINT IF EXISTS import_batches_portfolio_id_fkey;

UPDATE public.import_batches ib
SET portfolio_id = NULL
WHERE ib.portfolio_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.client_portfolios c WHERE c.id = ib.portfolio_id
  );

ALTER TABLE public.import_batches
  ADD CONSTRAINT import_batches_portfolio_id_fkey
  FOREIGN KEY (portfolio_id) REFERENCES public.client_portfolios(id) ON DELETE SET NULL;
