-- New columns for granular negotiation state tracking
-- SAFE: additive only, no changes to existing columns
ALTER TABLE public.ai_sessions
  ADD COLUMN IF NOT EXISTS negotiation_state TEXT DEFAULT 'novo_contato',
  ADD COLUMN IF NOT EXISTS offer_index INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS agreed_value NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS entrada_date DATE,
  ADD COLUMN IF NOT EXISTS installment_day INTEGER,
  ADD COLUMN IF NOT EXISTS installments_count INTEGER;

COMMENT ON COLUMN public.ai_sessions.negotiation_state IS 'Granular sub-state within current_phase (novo_contato, identidade_validando, oferta_1..4, formalizacao_*, etc)';
COMMENT ON COLUMN public.ai_sessions.offer_index IS '0=not started, 1-4=which offer tier in the ladder';
