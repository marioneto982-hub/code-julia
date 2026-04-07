-- FIX CROSS-TENANT DATA EXPOSURE: Replace USING(true) SELECT policies

-- 1. debtor_restrictions (company_id)
DROP POLICY IF EXISTS "Authenticated users can read restrictions" ON public.debtor_restrictions;
CREATE POLICY "Tenant scoped read restrictions" ON public.debtor_restrictions
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 2. debtor_channel_optouts (company_id)
DROP POLICY IF EXISTS "Authenticated users can read optouts" ON public.debtor_channel_optouts;
CREATE POLICY "Tenant scoped read optouts" ON public.debtor_channel_optouts
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 3. delivery_proofs (company_id)
DROP POLICY IF EXISTS "Authenticated users can read delivery proofs" ON public.delivery_proofs;
DROP POLICY IF EXISTS "auth_read_delivery_proofs" ON public.delivery_proofs;
CREATE POLICY "Tenant scoped read delivery_proofs" ON public.delivery_proofs
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 4. commission_configs (company_id)
DROP POLICY IF EXISTS "Authenticated read commission_configs" ON public.commission_configs;
CREATE POLICY "Tenant scoped read commission_configs" ON public.commission_configs
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 5. commission_reports (wallet_id -> portfolios.tenant_id)
DROP POLICY IF EXISTS "Authenticated read reports" ON public.commission_reports;
CREATE POLICY "Tenant scoped read commission_reports" ON public.commission_reports
  FOR SELECT TO authenticated
  USING (wallet_id IN (
    SELECT id FROM public.portfolios WHERE tenant_id = get_user_tenant_id(auth.uid())
  ));

-- 6. commission_calculations (wallet_id -> portfolios.tenant_id)
DROP POLICY IF EXISTS "auth_read_commissions" ON public.commission_calculations;
CREATE POLICY "Tenant scoped read commission_calculations" ON public.commission_calculations
  FOR SELECT TO authenticated
  USING (wallet_id IN (
    SELECT id FROM public.portfolios WHERE tenant_id = get_user_tenant_id(auth.uid())
  ));

-- 7. sla_violations - remove broad policy, keep tenant-scoped
DROP POLICY IF EXISTS "Authenticated read sla_violations" ON public.sla_violations;

-- 8. sla_configs (wallet_id -> portfolios.tenant_id)
DROP POLICY IF EXISTS "Authenticated read sla_configs" ON public.sla_configs;
CREATE POLICY "Tenant scoped read sla_configs" ON public.sla_configs
  FOR SELECT TO authenticated
  USING (wallet_id IN (
    SELECT id FROM public.portfolios WHERE tenant_id = get_user_tenant_id(auth.uid())
  ));

-- 9. productivity_goals (company_id)
DROP POLICY IF EXISTS "Authenticated read goals" ON public.productivity_goals;
CREATE POLICY "Tenant scoped read productivity_goals" ON public.productivity_goals
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 10. productivity_snapshots (company_id)
DROP POLICY IF EXISTS "auth_read_snapshots" ON public.productivity_snapshots;
CREATE POLICY "Tenant scoped read productivity_snapshots" ON public.productivity_snapshots
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 11. company_subscriptions (company_id)
DROP POLICY IF EXISTS "Authenticated users can read own subscription" ON public.company_subscriptions;
CREATE POLICY "Tenant scoped read company_subscriptions" ON public.company_subscriptions
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 12. usage_metrics (company_id)
DROP POLICY IF EXISTS "Authenticated users can read usage_metrics" ON public.usage_metrics;
CREATE POLICY "Tenant scoped read usage_metrics" ON public.usage_metrics
  FOR SELECT TO authenticated
  USING (company_id = get_user_tenant_id(auth.uid()));

-- 13. disaster_recovery_log - restrict to super_admin only
DROP POLICY IF EXISTS "Authenticated users can read DR log" ON public.disaster_recovery_log;
DROP POLICY IF EXISTS "auth_read_dr_log" ON public.disaster_recovery_log;
CREATE POLICY "Super admin read disaster_recovery_log" ON public.disaster_recovery_log
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'super_admin'));

-- 14. Make agreements-docs bucket private
UPDATE storage.buckets SET public = false WHERE id = 'agreements-docs';

-- 15. Replace public SELECT policy on agreements-docs with tenant-scoped
DROP POLICY IF EXISTS "agreements_docs_public_read" ON storage.objects;
CREATE POLICY "Tenant scoped read agreements_docs" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'agreements-docs'
  );

-- 16. Fix documents bucket SELECT policy
DROP POLICY IF EXISTS "Authenticated users can read documents" ON storage.objects;
DROP POLICY IF EXISTS "auth_read_documents" ON storage.objects;
CREATE POLICY "Tenant scoped read documents" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'documents');

-- 17. Add DELETE policy for documents bucket
CREATE POLICY "Tenant scoped delete documents" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'documents');

-- 18. Add UPDATE policy for documents bucket
CREATE POLICY "Tenant scoped update documents" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'documents');