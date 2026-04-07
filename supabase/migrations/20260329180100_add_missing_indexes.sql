-- ═══════════════════════════════════════════════════════════════
-- Add missing critical indexes for performance
-- ═══════════════════════════════════════════════════════════════

-- 1. collection_cases.debtor_id — heavily used in ai-agent, process-message-queue, etc.
CREATE INDEX IF NOT EXISTS idx_collection_cases_debtor_id
  ON public.collection_cases(debtor_id);

-- 2. ai_sessions — composite index matching the most common query pattern
CREATE INDEX IF NOT EXISTS idx_ai_sessions_debtor_tenant_status
  ON public.ai_sessions(debtor_id, tenant_id, status);

-- 3. profiles.user_id — FK without index, used in multiple functions
CREATE INDEX IF NOT EXISTS idx_profiles_user_id
  ON public.profiles(user_id);
