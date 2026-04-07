-- 1. Phone indexes for faster debtor lookup
CREATE INDEX IF NOT EXISTS idx_debtors_phone_primary ON public.debtors (phone_primary) WHERE phone_primary IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_debtors_phone_secondary ON public.debtors (phone_secondary) WHERE phone_secondary IS NOT NULL;

-- 2. Partial unique index on ai_sessions to prevent duplicate active sessions per case
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_sessions_active_case ON public.ai_sessions (case_id) WHERE (status = 'active');