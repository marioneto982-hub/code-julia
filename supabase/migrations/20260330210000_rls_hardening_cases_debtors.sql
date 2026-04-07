-- ============================================================
-- RLS HARDENING: collection_cases + debtors
-- ============================================================
-- Both tables were created with a single permissive FOR ALL
-- policy that grants DELETE to any authenticated tenant member.
-- Replace with explicit per-operation policies:
--   SELECT / INSERT / UPDATE → any authenticated tenant member
--   DELETE                   → tenant_admin or super_admin only
-- Pattern mirrors 20260330150000_rls_hardening_agreements_billing.sql
-- ============================================================

-- ─── 1. collection_cases ─────────────────────────────────────────────────────

-- Drop the original permissive FOR ALL policy
DROP POLICY IF EXISTS "Tenant access cases" ON public.collection_cases;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "cc_tenant_select"
  ON public.collection_cases
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "cc_tenant_insert"
  ON public.collection_cases
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: any tenant member may update cases they can see;
--         resulting row must still belong to own tenant
CREATE POLICY "cc_tenant_update"
  ON public.collection_cases
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin may hard-delete a case
CREATE POLICY "cc_admin_delete"
  ON public.collection_cases
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 2. debtors ──────────────────────────────────────────────────────────────

-- Drop the original permissive FOR ALL policy
DROP POLICY IF EXISTS "Tenant access debtors" ON public.debtors;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "dbt_tenant_select"
  ON public.debtors
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "dbt_tenant_insert"
  ON public.debtors
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: any tenant member; row stays in own tenant
CREATE POLICY "dbt_tenant_update"
  ON public.debtors
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin
--         (LGPD right-to-erasure flows must go through an admin action)
CREATE POLICY "dbt_admin_delete"
  ON public.debtors
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );
