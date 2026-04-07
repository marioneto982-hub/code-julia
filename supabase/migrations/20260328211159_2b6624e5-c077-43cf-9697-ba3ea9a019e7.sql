
-- Limpar histórico completo do Mario
DELETE FROM ai_message_classifications WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_agent_actions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_offer_history WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_handoff_summaries WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_sessions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM conversation_sessions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM message_queue WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM case_interactions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_debtor_memory WHERE debtor_id = '5d50845d-cc92-4d96-b3bc-22aaee300194';
DELETE FROM case_contacts WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
UPDATE collection_cases SET stage = 'novo', updated_at = now() WHERE id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM idempotency_keys WHERE idempotency_key LIKE '%5d50845d%' OR idempotency_key LIKE '%a7800818%';
