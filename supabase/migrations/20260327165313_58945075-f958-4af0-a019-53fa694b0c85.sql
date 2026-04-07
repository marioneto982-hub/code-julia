
DELETE FROM ai_message_classifications WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_agent_actions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_offer_history WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_handoff_summaries WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM ai_sessions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM case_interactions WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM case_contacts WHERE case_id = 'a7800818-aac6-4cf0-8d16-4cb11e6aa716';
DELETE FROM idempotency_keys WHERE expires_at < now();
