ALTER TABLE public.ai_sessions
ADD COLUMN IF NOT EXISTS current_phase integer NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS identidade_confirmada boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS cpf_confirmado boolean NOT NULL DEFAULT false;

UPDATE public.ai_sessions
SET current_phase = COALESCE(NULLIF(current_phase, 1), negotiation_phase, 1),
    identidade_confirmada = COALESCE(identidade_confirmada, false) OR COALESCE(negotiation_phase, 1) >= 3,
    cpf_confirmado = COALESCE(cpf_confirmado, false) OR COALESCE(negotiation_phase, 1) >= 3;

CREATE INDEX IF NOT EXISTS idx_ai_sessions_case_status_current_phase
ON public.ai_sessions (case_id, status, current_phase);