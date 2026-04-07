-- ═══════════════════════════════════════════════════════════════════
-- RLS Tenant Isolation — Final Fix
-- Closes all remaining USING(true) leaks on tenant-scoped tables.
-- Scopes Admin manage policies so tenant_admin cannot cross tenants.
-- ═══════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────────────────────────
-- 1. commission_calculations
--    No direct company/tenant column — scope via wallet_id → portfolios
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "auth_read_commissions" ON public.commission_calculations;
DO $$ BEGIN
  CREATE POLICY "tenant_read_commissions" ON public.commission_calculations
    FOR SELECT TO authenticated
    USING (wallet_id IN (
      SELECT id FROM public.portfolios
      WHERE tenant_id = public.get_user_tenant_id(auth.uid())
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 2. productivity_snapshots  (company_id)
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "auth_read_snapshots" ON public.productivity_snapshots;
DO $$ BEGIN
  CREATE POLICY "tenant_read_productivity_snapshots" ON public.productivity_snapshots
    FOR SELECT TO authenticated
    USING (company_id = public.get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 3. delivery_proofs  (company_id)
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated users can read delivery proofs" ON public.delivery_proofs;
DROP POLICY IF EXISTS "auth_read_delivery_proofs" ON public.delivery_proofs;
DO $$ BEGIN
  CREATE POLICY "tenant_read_delivery_proofs" ON public.delivery_proofs
    FOR SELECT TO authenticated
    USING (company_id = public.get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 4. commission_configs  (company_id)
--    Also fixes Admin manage — adds tenant scope for tenant_admin
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read commission_configs" ON public.commission_configs;
DROP POLICY IF EXISTS "Admin manage commission_configs" ON public.commission_configs;
DO $$ BEGIN
  CREATE POLICY "tenant_read_commission_configs" ON public.commission_configs
    FOR SELECT TO authenticated
    USING (company_id = public.get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE POLICY "admin_manage_commission_configs" ON public.commission_configs
    FOR ALL TO authenticated
    USING (
      (public.has_role(auth.uid(), 'tenant_admin') AND company_id = public.get_user_tenant_id(auth.uid()))
      OR public.has_role(auth.uid(), 'super_admin')
    )
    WITH CHECK (
      (public.has_role(auth.uid(), 'tenant_admin') AND company_id = public.get_user_tenant_id(auth.uid()))
      OR public.has_role(auth.uid(), 'super_admin')
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 5. commission_reports  (wallet_id → portfolios)
--    Also fixes Admin manage
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read reports" ON public.commission_reports;
DROP POLICY IF EXISTS "Admin manage reports" ON public.commission_reports;
DO $$ BEGIN
  CREATE POLICY "tenant_read_commission_reports" ON public.commission_reports
    FOR SELECT TO authenticated
    USING (wallet_id IN (
      SELECT id FROM public.portfolios
      WHERE tenant_id = public.get_user_tenant_id(auth.uid())
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE POLICY "admin_manage_commission_reports" ON public.commission_reports
    FOR ALL TO authenticated
    USING (
      (public.has_role(auth.uid(), 'tenant_admin') AND wallet_id IN (
        SELECT id FROM public.portfolios WHERE tenant_id = public.get_user_tenant_id(auth.uid())
      ))
      OR public.has_role(auth.uid(), 'super_admin')
    )
    WITH CHECK (
      (public.has_role(auth.uid(), 'tenant_admin') AND wallet_id IN (
        SELECT id FROM public.portfolios WHERE tenant_id = public.get_user_tenant_id(auth.uid())
      ))
      OR public.has_role(auth.uid(), 'super_admin')
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 6. sla_configs  (wallet_id → portfolios)
--    Also fixes Admin manage
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read sla_configs" ON public.sla_configs;
DROP POLICY IF EXISTS "Admin manage sla_configs" ON public.sla_configs;
DO $$ BEGIN
  CREATE POLICY "tenant_read_sla_configs" ON public.sla_configs
    FOR SELECT TO authenticated
    USING (wallet_id IN (
      SELECT id FROM public.portfolios
      WHERE tenant_id = public.get_user_tenant_id(auth.uid())
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE POLICY "admin_manage_sla_configs" ON public.sla_configs
    FOR ALL TO authenticated
    USING (
      (public.has_role(auth.uid(), 'tenant_admin') AND wallet_id IN (
        SELECT id FROM public.portfolios WHERE tenant_id = public.get_user_tenant_id(auth.uid())
      ))
      OR public.has_role(auth.uid(), 'super_admin')
    )
    WITH CHECK (
      (public.has_role(auth.uid(), 'tenant_admin') AND wallet_id IN (
        SELECT id FROM public.portfolios WHERE tenant_id = public.get_user_tenant_id(auth.uid())
      ))
      OR public.has_role(auth.uid(), 'super_admin')
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 7. sla_violations  (tenant_id — added via ALTER TABLE, may be null for old rows)
--    Drop the old USING(true) policy; tenant_access_sla_violations + auth_read_sla
--    already exist and are scoped — but the original USING(true) overrides them.
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Authenticated read own tenant sla_violations" ON public.sla_violations;
-- Note: tenant_access_sla_violations (FOR ALL) and auth_read_sla (SELECT) are
-- already correctly scoped by prior migrations — no new policy needed here.

-- ──────────────────────────────────────────────────────────────────
-- 8. productivity_goals  (company_id)
--    Also fixes Admin manage
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated read goals" ON public.productivity_goals;
DROP POLICY IF EXISTS "Admin manage goals" ON public.productivity_goals;
DO $$ BEGIN
  CREATE POLICY "tenant_read_productivity_goals" ON public.productivity_goals
    FOR SELECT TO authenticated
    USING (company_id = public.get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE POLICY "admin_manage_productivity_goals" ON public.productivity_goals
    FOR ALL TO authenticated
    USING (
      (public.has_role(auth.uid(), 'tenant_admin') AND company_id = public.get_user_tenant_id(auth.uid()))
      OR public.has_role(auth.uid(), 'super_admin')
    )
    WITH CHECK (
      (public.has_role(auth.uid(), 'tenant_admin') AND company_id = public.get_user_tenant_id(auth.uid()))
      OR public.has_role(auth.uid(), 'super_admin')
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 9. debtor_channel_optouts  (company_id)
--    INSERT/UPDATE already fixed in prior migration — only SELECT remains
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated users can read optouts" ON public.debtor_channel_optouts;
DO $$ BEGIN
  CREATE POLICY "tenant_read_debtor_optouts" ON public.debtor_channel_optouts
    FOR SELECT TO authenticated
    USING (company_id = public.get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────────────────────────
-- 10. debtor_restrictions  (company_id)
--     INSERT/UPDATE already fixed in prior migration — only SELECT remains
-- ──────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Authenticated users can read restrictions" ON public.debtor_restrictions;
DO $$ BEGIN
  CREATE POLICY "tenant_read_debtor_restrictions" ON public.debtor_restrictions
    FOR SELECT TO authenticated
    USING (company_id = public.get_user_tenant_id(auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
