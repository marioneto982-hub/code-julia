-- Tabela de controle de sessões de conversa por devedor
CREATE TABLE public.conversation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id uuid NOT NULL REFERENCES public.debtors(id) ON DELETE CASCADE,
  case_id uuid REFERENCES public.collection_cases(id) ON DELETE SET NULL,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'waiting')),
  current_step text NOT NULL DEFAULT 'greeting',
  turn_count integer NOT NULL DEFAULT 0,
  locked boolean NOT NULL DEFAULT false,
  locked_at timestamptz,
  last_message_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Índice para busca rápida de sessão ativa por devedor (apenas 1 ativa por devedor/tenant)
CREATE UNIQUE INDEX idx_conversation_sessions_active_debtor
  ON public.conversation_sessions (debtor_id, tenant_id)
  WHERE status = 'active';

-- Índice para limpeza de locks travados
CREATE INDEX idx_conversation_sessions_locked
  ON public.conversation_sessions (locked, locked_at)
  WHERE locked = true;

-- Trigger updated_at
CREATE TRIGGER trg_conversation_sessions_updated_at
  BEFORE UPDATE ON public.conversation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.fn_auto_updated_at();

-- RLS
ALTER TABLE public.conversation_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access on conversation_sessions"
  ON public.conversation_sessions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users read own tenant sessions"
  ON public.conversation_sessions
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));