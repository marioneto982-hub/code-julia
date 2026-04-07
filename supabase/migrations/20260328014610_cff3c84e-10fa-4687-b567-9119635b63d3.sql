
ALTER TABLE public.conversation_sessions 
ADD COLUMN IF NOT EXISTS current_phase integer NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS identity_confirmed boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS presentation_done boolean NOT NULL DEFAULT false;
