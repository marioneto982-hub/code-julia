-- Corrective migration for conversation_errors.
-- The table already exists in an earlier migration; here we only ensure
-- the expected schema bits, policies, and indexes are present.

ALTER TABLE public.conversation_errors
  ADD COLUMN IF NOT EXISTS visualizado boolean DEFAULT false;

ALTER TABLE public.conversation_errors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation" ON public.conversation_errors;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'conversation_errors'
      AND policyname = 'Users can view errors for their tenant'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Users can view errors for their tenant"
      ON public.conversation_errors
      FOR SELECT
      TO authenticated
      USING (tenant_id = public.get_user_tenant_id(auth.uid()))
    $policy$;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'conversation_errors'
      AND policyname = 'Service role full access on conversation_errors'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Service role full access on conversation_errors"
      ON public.conversation_errors
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true)
    $policy$;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_rel pr
    JOIN pg_publication p ON p.oid = pr.prpubid
    JOIN pg_class c ON c.oid = pr.prrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE p.pubname = 'supabase_realtime'
      AND n.nspname = 'public'
      AND c.relname = 'conversation_errors'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_errors';
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_conversation_errors_session
  ON public.conversation_errors(session_id);

CREATE INDEX IF NOT EXISTS idx_conversation_errors_tenant_created
  ON public.conversation_errors(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversation_errors_requer_humano
  ON public.conversation_errors(tenant_id, requer_humano, visualizado)
  WHERE requer_humano = true;
