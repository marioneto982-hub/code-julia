-- Corrective index migration.
-- Avoid reusing existing index names with different definitions, because
-- CREATE INDEX IF NOT EXISTS only checks the name and would silently no-op.

CREATE INDEX IF NOT EXISTS idx_conversation_sessions_debtor_status
  ON public.conversation_sessions(debtor_id, status);

CREATE INDEX IF NOT EXISTS idx_conversation_sessions_tenant_status
  ON public.conversation_sessions(tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_case_interactions_case_created_at
  ON public.case_interactions(case_id, created_at DESC);
