-- FIX OVERLY PERMISSIVE RLS POLICIES v3

-- api_versions
DROP POLICY IF EXISTS "Service role manages API versions" ON public.api_versions;
DROP POLICY IF EXISTS "Authenticated can read API versions" ON public.api_versions;
CREATE POLICY "sr_api_versions" ON public.api_versions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_api_versions" ON public.api_versions FOR SELECT TO authenticated USING (true);

-- audit_logs
DROP POLICY IF EXISTS "service_role_insert_audit_logs" ON public.audit_logs;
CREATE POLICY "sr_insert_audit_logs" ON public.audit_logs FOR INSERT TO service_role WITH CHECK (true);

-- commission_calculations
DROP POLICY IF EXISTS "Service insert calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Service update calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Authenticated read calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Service role insert calculations" ON public.commission_calculations;
DROP POLICY IF EXISTS "Service role update calculations" ON public.commission_calculations;
CREATE POLICY "sr_insert_commissions" ON public.commission_calculations FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "sr_update_commissions" ON public.commission_calculations FOR UPDATE TO service_role USING (true);
CREATE POLICY "auth_read_commissions" ON public.commission_calculations FOR SELECT TO authenticated USING (true);

-- cron_job_health
DROP POLICY IF EXISTS "Service role manages cron health" ON public.cron_job_health;
DROP POLICY IF EXISTS "Authenticated can read cron health" ON public.cron_job_health;
CREATE POLICY "sr_cron_health" ON public.cron_job_health FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_cron_health" ON public.cron_job_health FOR SELECT TO authenticated USING (true);

-- debtor_portal_sessions
DROP POLICY IF EXISTS "Service manage portal sessions" ON public.debtor_portal_sessions;
DROP POLICY IF EXISTS "Service role manages portal sessions" ON public.debtor_portal_sessions;
CREATE POLICY "sr_portal_sessions" ON public.debtor_portal_sessions FOR ALL TO service_role USING (true) WITH CHECK (true);

-- delivery_proofs
DROP POLICY IF EXISTS "Authenticated users can insert delivery proofs" ON public.delivery_proofs;
DROP POLICY IF EXISTS "Service role insert delivery proofs" ON public.delivery_proofs;
DROP POLICY IF EXISTS "Authenticated read delivery proofs" ON public.delivery_proofs;
CREATE POLICY "sr_insert_delivery_proofs" ON public.delivery_proofs FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "auth_read_delivery_proofs" ON public.delivery_proofs FOR SELECT TO authenticated USING (true);

-- disaster_recovery_log
DROP POLICY IF EXISTS "Service role manages DR log" ON public.disaster_recovery_log;
DROP POLICY IF EXISTS "Authenticated can read DR log" ON public.disaster_recovery_log;
CREATE POLICY "sr_dr_log" ON public.disaster_recovery_log FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_dr_log" ON public.disaster_recovery_log FOR SELECT TO authenticated USING (true);

-- idempotency_keys
DROP POLICY IF EXISTS "Service role manages idempotency" ON public.idempotency_keys;
CREATE POLICY "sr_idempotency" ON public.idempotency_keys FOR ALL TO service_role USING (true) WITH CHECK (true);

-- notifications
DROP POLICY IF EXISTS "notif_insert" ON public.notifications;
DROP POLICY IF EXISTS "Service role insert notifications" ON public.notifications;
CREATE POLICY "sr_insert_notifications" ON public.notifications FOR INSERT TO service_role WITH CHECK (true);

-- productivity_snapshots
DROP POLICY IF EXISTS "Service insert snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Service update snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Service role insert snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Service role update snapshots" ON public.productivity_snapshots;
DROP POLICY IF EXISTS "Authenticated read snapshots" ON public.productivity_snapshots;
CREATE POLICY "sr_insert_snapshots" ON public.productivity_snapshots FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "sr_update_snapshots" ON public.productivity_snapshots FOR UPDATE TO service_role USING (true);
CREATE POLICY "auth_read_snapshots" ON public.productivity_snapshots FOR SELECT TO authenticated USING (true);

-- rate_limit_buckets
DROP POLICY IF EXISTS "Service role manages rate limits" ON public.rate_limit_buckets;
CREATE POLICY "sr_rate_limits" ON public.rate_limit_buckets FOR ALL TO service_role USING (true) WITH CHECK (true);

-- sla_violations
DROP POLICY IF EXISTS "Service insert sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Service update sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Service role insert sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Service role update sla_violations" ON public.sla_violations;
DROP POLICY IF EXISTS "Authenticated read own tenant sla_violations" ON public.sla_violations;
CREATE POLICY "sr_insert_sla" ON public.sla_violations FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "sr_update_sla" ON public.sla_violations FOR UPDATE TO service_role USING (true);
CREATE POLICY "auth_read_sla" ON public.sla_violations FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));

-- webhook_events (missing policy)
DROP POLICY IF EXISTS "Service role manages webhook events" ON public.webhook_events;
DROP POLICY IF EXISTS "Authenticated read own tenant webhook events" ON public.webhook_events;
CREATE POLICY "sr_webhook_events" ON public.webhook_events FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_read_webhook_events" ON public.webhook_events FOR SELECT TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()));