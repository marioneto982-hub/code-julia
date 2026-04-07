ALTER TABLE public.conversation_sessions
ADD COLUMN IF NOT EXISTS phase5_substep text;

COMMENT ON COLUMN public.conversation_sessions.phase5_substep IS 'Sub-passo persistido da Fase 5: aguardando_confirmacao_endereco, aguardando_confirmacao_valores, aguardando_documento, aguardando_confirmacao_documento, concluido';