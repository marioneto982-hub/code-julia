ALTER TABLE public.ai_sessions
ADD COLUMN IF NOT EXISTS discount_index INTEGER DEFAULT 0;
