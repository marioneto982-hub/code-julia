
-- RLS policies for new tables
CREATE POLICY "Tenant access agreement_renegotiation_history" ON public.agreement_renegotiation_history
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access company_setup_status" ON public.company_setup_status
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access case_score_history" ON public.case_score_history
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access report_exports" ON public.report_exports
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));
