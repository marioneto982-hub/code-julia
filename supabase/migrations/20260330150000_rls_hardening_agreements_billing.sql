-- ============================================================
-- RLS HARDENING: signed_agreements + asaas_payments
-- ============================================================
-- Goals:
--   1. Replace permissive FOR ALL with explicit per-operation policies
--      that include WITH CHECK on INSERT/UPDATE
--   2. Add role-based policies: tenant_admin manages, authenticated reads
--   3. Harden storage bucket policies (agreements-docs)
--   4. Add missing compound indexes for ApprovalQueuePage / AutoBillingPage queries
-- ============================================================

-- ─── 1. signed_agreements ────────────────────────────────────────────────────

-- Drop existing permissive ALL policy
DROP POLICY IF EXISTS "signed_agreements_tenant" ON public.signed_agreements;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "sa_tenant_select"
  ON public.signed_agreements
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant, enforced on both sides
CREATE POLICY "sa_tenant_insert"
  ON public.signed_agreements
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: can only update rows that belong to own tenant,
--         and the resulting row must still belong to own tenant
CREATE POLICY "sa_tenant_update"
  ON public.signed_agreements
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: only tenant_admin or super_admin may hard-delete
CREATE POLICY "sa_admin_delete"
  ON public.signed_agreements
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 2. asaas_payments ───────────────────────────────────────────────────────

-- Drop existing permissive ALL policy
DROP POLICY IF EXISTS "asaas_payments_tenant" ON public.asaas_payments;

-- SELECT: any authenticated user in the same tenant
CREATE POLICY "ap_tenant_select"
  ON public.asaas_payments
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- INSERT: only within the caller's tenant
CREATE POLICY "ap_tenant_insert"
  ON public.asaas_payments
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- UPDATE: payment status may be updated by any tenant member
--         (e.g. marking as paid after webhook confirmation from frontend)
CREATE POLICY "ap_tenant_update"
  ON public.asaas_payments
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- DELETE: admin only
CREATE POLICY "ap_admin_delete"
  ON public.asaas_payments
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 3. asaas_payment_installments ──────────────────────────────────────────

-- Drop existing permissive ALL policy
DROP POLICY IF EXISTS "asaas_payment_installments_tenant" ON public.asaas_payment_installments;

CREATE POLICY "api_tenant_select"
  ON public.asaas_payment_installments
  FOR SELECT
  TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "api_tenant_insert"
  ON public.asaas_payment_installments
  FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "api_tenant_update"
  ON public.asaas_payment_installments
  FOR UPDATE
  TO authenticated
  USING  (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "api_admin_delete"
  ON public.asaas_payment_installments
  FOR DELETE
  TO authenticated
  USING (
    (
      public.has_role(auth.uid(), 'tenant_admin')
      AND tenant_id = public.get_user_tenant_id(auth.uid())
    )
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- ─── 4. Storage bucket policies — agreements-docs ────────────────────────────
-- The existing "agreements_docs_public_read" allows ANY unauthenticated user
-- to read signed contracts. Restrict to authenticated users only.
-- QR codes remain public (shared with debtors via WhatsApp link).

DROP POLICY IF EXISTS "agreements_docs_public_read" ON storage.objects;

CREATE POLICY "agreements_docs_authenticated_read"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'agreements-docs');

-- Service role (Edge Functions) must still be able to write
-- (existing "agreements_docs_service_write" covers this, leave it)

-- ─── 5. Missing compound indexes for new pages ───────────────────────────────

-- ApprovalQueuePage: SELECT * WHERE tenant_id = X AND status = 'aguardando_revisao'
CREATE INDEX IF NOT EXISTS idx_signed_agreements_tenant_status
  ON public.signed_agreements (tenant_id, status);

-- AutoBillingPage: SELECT * WHERE tenant_id = X AND status = 'assinado'
-- (covered by the same index above — status is the 2nd column)

-- AutoBillingPage: SELECT acordo_id FROM asaas_payments WHERE tenant_id = X AND acordo_id IN (...)
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_acordo
  ON public.asaas_payments (tenant_id, acordo_id);

-- Dashboard badge: COUNT WHERE tenant_id = X AND status = 'aguardando_revisao'
-- (covered by idx_signed_agreements_tenant_status)

-- AutoBillingPage payments list: ORDER BY criado_em DESC
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_created
  ON public.asaas_payments (tenant_id, criado_em DESC);

-- Dashboard PIX today: WHERE tenant_id = X AND criado_em BETWEEN today
-- (covered by idx_asaas_payments_tenant_created with partial would be ideal)
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_status
  ON public.asaas_payments (tenant_id, status);

-- signed_agreements: devedor lookup
CREATE INDEX IF NOT EXISTS idx_signed_agreements_tenant_devedor
  ON public.signed_agreements (tenant_id, devedor_id);

-- signed_agreements: caso lookup
CREATE INDEX IF NOT EXISTS idx_signed_agreements_tenant_caso
  ON public.signed_agreements (tenant_id, caso_id);

-- ─── 6. Partial index: pending approvals (hot path for badge counter) ────────
CREATE INDEX IF NOT EXISTS idx_signed_agreements_pending_approval
  ON public.signed_agreements (tenant_id, criado_em DESC)
  WHERE status = 'aguardando_revisao';
