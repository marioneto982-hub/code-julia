-- Model tier tracking for Julia 2-tier architecture (MINI/PREMIUM)
-- Backward compatible: new columns with defaults

ALTER TABLE ai_agent_actions
  ADD COLUMN IF NOT EXISTS model_tier text DEFAULT 'mini',
  ADD COLUMN IF NOT EXISTS model_tier_reason text;

COMMENT ON COLUMN ai_agent_actions.model_tier IS 'Which model tier was used: mini, premium, or humano';
COMMENT ON COLUMN ai_agent_actions.model_tier_reason IS 'Why this tier was selected by the model router';
