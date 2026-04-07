-- ============================================================
-- RecuperaCRM — Reset conversacional seguro para devedor Mario
-- CPF: 05013897173
-- Data: 2026-04-02
--
-- OBJETIVO: Limpar contexto conversacional para simular novo
--           primeiro contato da Júlia, preservando tudo mais.
--
-- O QUE SERÁ FEITO (não-destrutivo):
--   1. Fechar ai_sessions ativas → status='completed'
--   2. Fechar conversation_sessions ativas → status='closed'
--   3. Resetar ai_debtor_memory → limpar perfil e resumo
--
-- O QUE NÃO SERÁ ALTERADO:
--   - debtors (cadastro)
--   - collection_cases (casos)
--   - debt_items / parcelas
--   - ai_agent_actions (trilha de auditoria)
--   - ai_message_classifications (auditoria)
--   - ai_offer_history (auditoria)
--   - ai_handoff_summaries (auditoria)
--   - conversation_errors (auditoria)
--   - case_interactions (auditoria)
--   - client_portfolios (carteiras)
-- ============================================================

-- ========== PASSO 0: DIAGNÓSTICO (executar primeiro para validar) ==========

-- 0a. Encontrar o devedor Mario
SELECT id AS debtor_id, name, document_number, tenant_id
FROM debtors
WHERE document_number = '05013897173'
  AND deleted_at IS NULL;

-- 0b. Encontrar o caso vinculado ao Mario
SELECT cc.id AS case_id, cc.portfolio_id, cc.stage, cc.total_debt, cc.tenant_id
FROM collection_cases cc
JOIN debtors d ON d.id = cc.debtor_id
WHERE d.document_number = '05013897173'
  AND cc.deleted_at IS NULL;

-- 0c. Sessões AI ativas do Mario
SELECT s.id AS session_id, s.case_id, s.status, s.channel,
       s.total_turns, s.current_phase, s.negotiation_phase,
       s.identidade_confirmada, s.cpf_confirmado,
       s.started_at, s.ended_at
FROM ai_sessions s
JOIN collection_cases cc ON cc.id = s.case_id
JOIN debtors d ON d.id = cc.debtor_id
WHERE d.document_number = '05013897173'
  AND s.status = 'active';

-- 0d. Conversation sessions ativas do Mario
SELECT cs.id, cs.debtor_id, cs.case_id, cs.status,
       cs.current_step, cs.current_phase, cs.turn_count,
       cs.identity_confirmed, cs.presentation_done, cs.address_confirmed,
       cs.phase5_substep
FROM conversation_sessions cs
JOIN debtors d ON d.id = cs.debtor_id
WHERE d.document_number = '05013897173'
  AND cs.status = 'active';

-- 0e. Memória do devedor
SELECT dm.id, dm.debtor_id, dm.company_id,
       dm.behavioral_profile, dm.negotiation_style,
       dm.total_sessions, dm.promises_kept_count, dm.promises_broken_count,
       dm.last_session_summary, dm.key_facts
FROM ai_debtor_memory dm
JOIN debtors d ON d.id = dm.debtor_id
WHERE d.document_number = '05013897173';

-- 0f. Contagem de ações (audit trail — NÃO será apagado)
SELECT COUNT(*) AS total_actions
FROM ai_agent_actions a
JOIN ai_sessions s ON s.id = a.session_id
JOIN collection_cases cc ON cc.id = s.case_id
JOIN debtors d ON d.id = cc.debtor_id
WHERE d.document_number = '05013897173';


-- ============================================================
-- ========== PASSO 1: EXECUTAR A LIMPEZA (APÓS VALIDAR ACIMA) ==========
-- ============================================================
-- DESCOMENTE AS LINHAS ABAIXO SOMENTE APÓS VERIFICAR O DIAGNÓSTICO

/*

-- 1. Fechar ai_sessions ativas do Mario
UPDATE ai_sessions
SET status = 'completed',
    ended_at = now()
WHERE status = 'active'
  AND case_id IN (
    SELECT cc.id FROM collection_cases cc
    JOIN debtors d ON d.id = cc.debtor_id
    WHERE d.document_number = '05013897173'
      AND cc.deleted_at IS NULL
  );

-- 2. Fechar conversation_sessions ativas do Mario
UPDATE conversation_sessions
SET status = 'closed',
    locked = false,
    locked_at = NULL,
    updated_at = now()
WHERE status = 'active'
  AND debtor_id IN (
    SELECT id FROM debtors WHERE document_number = '05013897173' AND deleted_at IS NULL
  );

-- 3. Resetar ai_debtor_memory do Mario (limpar contexto, preservar o registro)
UPDATE ai_debtor_memory
SET behavioral_profile = NULL,
    negotiation_style = 'unknown',
    last_session_summary = NULL,
    last_session_id = NULL,
    key_facts = '[]'::jsonb,
    worst_rejection_notes = NULL,
    last_updated_at = now()
WHERE debtor_id IN (
    SELECT id FROM debtors WHERE document_number = '05013897173' AND deleted_at IS NULL
);

-- 4. Verificação pós-limpeza
SELECT 'ai_sessions ativas restantes' AS check_type, COUNT(*) AS total
FROM ai_sessions s
JOIN collection_cases cc ON cc.id = s.case_id
JOIN debtors d ON d.id = cc.debtor_id
WHERE d.document_number = '05013897173' AND s.status = 'active'

UNION ALL

SELECT 'conversation_sessions ativas restantes', COUNT(*)
FROM conversation_sessions cs
JOIN debtors d ON d.id = cs.debtor_id
WHERE d.document_number = '05013897173' AND cs.status = 'active'

UNION ALL

SELECT 'ai_agent_actions preservadas (auditoria)', COUNT(*)
FROM ai_agent_actions a
JOIN ai_sessions s ON s.id = a.session_id
JOIN collection_cases cc ON cc.id = s.case_id
JOIN debtors d ON d.id = cc.debtor_id
WHERE d.document_number = '05013897173';

*/
