-- ============================================================
-- TENANT AUTO-CHARGE CONFIG
-- Enables per-tenant daily automatic PIX generation for
-- overdue cases that have no pending payment yet.
-- ============================================================

-- ── 1. Table ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.tenant_auto_charge_config (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID        NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  dias_atraso_min INTEGER     NOT NULL DEFAULT 5
                              CHECK (dias_atraso_min >= 1 AND dias_atraso_min <= 365),
  ativo           BOOLEAN     NOT NULL DEFAULT false,
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_tac_tenant
  ON public.tenant_auto_charge_config (tenant_id)
  WHERE ativo = true;

ALTER TABLE public.tenant_auto_charge_config ENABLE ROW LEVEL SECURITY;

-- ── 2. RLS: only the owning tenant can read / write ───────────────────────────

CREATE POLICY "tac_tenant_select"
  ON public.tenant_auto_charge_config FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "tac_tenant_insert"
  ON public.tenant_auto_charge_config FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "tac_tenant_update"
  ON public.tenant_auto_charge_config FOR UPDATE TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "tac_admin_delete"
  ON public.tenant_auto_charge_config FOR DELETE TO authenticated
  USING (
    (public.has_role(auth.uid(), 'tenant_admin')
     AND tenant_id = public.get_user_tenant_id(auth.uid()))
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ── 3. Register job in cron_job_health ───────────────────────────────────────

INSERT INTO public.cron_job_health (job_name, expected_interval_minutes, status)
VALUES ('overdue-auto-charge', 1440, 'unknown')
ON CONFLICT (job_name) DO UPDATE SET
  expected_interval_minutes = EXCLUDED.expected_interval_minutes,
  updated_at = now();

-- ── 4. Schedule via pg_cron — daily at 09:00 BRT (12:00 UTC), Mon–Fri ────────

SELECT cron.schedule(
  'overdue-auto-charge',
  '0 12 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/overdue-auto-charge',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);
