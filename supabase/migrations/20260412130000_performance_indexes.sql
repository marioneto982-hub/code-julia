-- Índices de performance — colunas mais consultadas (Júlia / ai-agent / filas)
--
-- Sem CONCURRENTLY: migrations Supabase rodam em transação; use o SQL Editor com
-- CONCURRENTLY se precisar evitar lock forte em tabela muito grande.
--
-- Cobertura existente no repo (nada a fazer além de no-op se reaplicar):
--   · idx_debtors_phone_primary, idx_debtors_phone_secondary → 20260328172504
--   · idx_debtors_document → 20260326230225 (document_number NOT NULL)
--   · idx_idempotency_key → 20260327010126
--   · idx_ai_sessions_case, idx_ai_sessions_case_status_current_phase → 740e8c77, 4ab3de90
--   · idx_case_interactions_case_created_at → 20260330090001
--   · idx_debts_debtor → 20260326230225
--
-- Novo nesta migration:
CREATE INDEX IF NOT EXISTS idx_conv_sessions_case_status
  ON public.conversation_sessions (case_id, status);

CREATE INDEX IF NOT EXISTS idx_debts_debtor_active
  ON public.debts (debtor_id)
  WHERE deleted_at IS NULL;
