-- ============================================================
-- RecuperaCRM — Disparo de cobrança Júlia para Mario
-- Executar APÓS o reset conversacional
--
-- Este script NÃO dispara diretamente.
-- Use a opção (A) via frontend ou (B) via curl abaixo.
-- ============================================================

-- Obter o case_id do Mario (necessário para o disparo)
SELECT cc.id AS case_id, cc.tenant_id, d.name AS debtor_name
FROM collection_cases cc
JOIN debtors d ON d.id = cc.debtor_id
WHERE d.document_number = '05013897173'
  AND cc.deleted_at IS NULL
  AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao', 'encerrado_com_recuperacao');

-- ============================================================
-- OPÇÃO A: Via Frontend (RECOMENDADO)
-- ============================================================
-- 1. Acesse /ai-config no RecuperaCRM
-- 2. Clique em "Selecionar Carteira e Disparar"
-- 3. Escolha a carteira do Mario
-- 4. Selecione o Mario na lista
-- 5. Confirme o disparo
--
-- Isso garante que o fluxo passe por todas as validações do frontend.

-- ============================================================
-- OPÇÃO B: Via curl (substitua os valores)
-- ============================================================
-- Execute no terminal local (NÃO no SQL Editor):
--
-- curl -X POST \
--   https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/ai-agent \
--   -H "Content-Type: application/json" \
--   -H "Authorization: Bearer <SEU_TOKEN_JWT_OU_ANON_KEY>" \
--   -d '{
--     "case_id": "<CASE_ID_DO_MARIO>",
--     "message": "__SYSTEM_INITIATE__",
--     "channel": "whatsapp",
--     "tenant_id": "<TENANT_ID>"
--   }'
--
-- Substitua:
--   <CASE_ID_DO_MARIO> = resultado da query acima
--   <TENANT_ID> = resultado da query acima
--   <SEU_TOKEN_JWT_OU_ANON_KEY> = token de autenticação

-- ============================================================
-- VERIFICAÇÃO PÓS-DISPARO
-- ============================================================

-- Nova sessão AI criada?
-- SELECT * FROM ai_sessions
-- WHERE case_id = '<CASE_ID_DO_MARIO>'
-- ORDER BY created_at DESC LIMIT 1;

-- Nova conversation_session criada?
-- SELECT * FROM conversation_sessions
-- WHERE debtor_id = (SELECT id FROM debtors WHERE document_number = '05013897173' AND deleted_at IS NULL)
-- ORDER BY created_at DESC LIMIT 1;

-- Primeira ação registrada (mensagem da Júlia)?
-- SELECT a.turn_number, a.inbound_message, a.outbound_message, a.created_at
-- FROM ai_agent_actions a
-- JOIN ai_sessions s ON s.id = a.session_id
-- WHERE s.case_id = '<CASE_ID_DO_MARIO>'
-- ORDER BY a.created_at DESC LIMIT 5;
