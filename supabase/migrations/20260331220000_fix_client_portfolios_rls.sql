-- ============================================================
-- FIX: client_portfolios RLS policies
-- ============================================================
-- Original policies compared tenant_id = auth.uid() which is
-- wrong: auth.uid() is a USER uuid, not a TENANT uuid.
-- Replace with get_user_tenant_id(auth.uid()) to correctly
-- resolve the calling user's tenant.
-- ============================================================

-- Drop the broken policies
DROP POLICY IF EXISTS "cp_select" ON public.client_portfolios;
DROP POLICY IF EXISTS "cp_insert" ON public.client_portfolios;
DROP POLICY IF EXISTS "cp_update" ON public.client_portfolios;
DROP POLICY IF EXISTS "cp_delete" ON public.client_portfolios;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "cp_tenant_select"
  ON public.client_portfolios
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "cp_tenant_insert"
  ON public.client_portfolios
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: any tenant member may update their own tenant's portfolios
CREATE POLICY "cp_tenant_update"
  ON public.client_portfolios
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin
CREATE POLICY "cp_admin_delete"
  ON public.client_portfolios
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ============================================================
-- SEED: test carteira for tenant 00000000-0000-0000-0000-000000000001
-- ============================================================
INSERT INTO public.client_portfolios (
  tenant_id, name, store_name, status, juros_diario, carencia_dias
)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Carteira Teste',
  'Loja Demonstração',
  'ativa',
  0.1,
  2
)
ON CONFLICT DO NOTHING;
