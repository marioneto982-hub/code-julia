-- ═══════════════════════════════════════════════════════════════
-- Performance indexes — high-frequency cron + frontend queries
-- ═══════════════════════════════════════════════════════════════
-- Covers:
--   · overdue-auto-charge  (daily cron, per-tenant case scan)
--   · promise-breach-check (daily cron, all-tenant promise scan)
--   · sla-monitor          (hourly cron, per-config inner loops)
--   · AutoChargeConfigPage (frontend, audit_logs + asaas_payments)
-- ═══════════════════════════════════════════════════════════════

-- ─── 1. collection_cases: overdue-auto-charge main scan ──────────────────────
-- Query: tenant_id=X, total_debt>0, deleted_at IS NULL,
--        stage NOT IN ('encerrado','pago'),
--        last_contact_at < cutoff  OR  (last_contact_at IS NULL AND created_at < cutoff)
-- Partial index eliminates dead rows (deleted/paid/closed) from the index entirely.
CREATE INDEX IF NOT EXISTS idx_cc_auto_charge
  ON public.collection_cases (tenant_id, stage, last_contact_at, created_at)
  WHERE deleted_at IS NULL AND total_debt > 0;

-- ─── 2. collection_cases: sla-monitor portfolio scans (checks 1 & 2) ────────
-- Query: portfolio_id=X, stage IN (...), created_at <= threshold
CREATE INDEX IF NOT EXISTS idx_cc_portfolio_stage_created
  ON public.collection_cases (portfolio_id, stage, created_at);

-- ─── 3. collection_cases: sla-monitor check 3 (stale last_contact_at) ───────
-- Query: portfolio_id=X, stage NOT IN (...), last_contact_at < threshold
CREATE INDEX IF NOT EXISTS idx_cc_portfolio_last_contact
  ON public.collection_cases (portfolio_id, last_contact_at);

-- ─── 4. asaas_payments: findOrCreateCustomer lookup ─────────────────────────
-- Query (N × per run): devedor_id=X, tenant_id=Y, gateway_customer_id IS NOT NULL
-- Partial: excludes the majority of rows that never had a customer created yet.
CREATE INDEX IF NOT EXISTS idx_asaas_payments_devedor_tenant_customer
  ON public.asaas_payments (devedor_id, tenant_id)
  WHERE gateway_customer_id IS NOT NULL;

-- ─── 5. payment_promises: promise-breach-check (cross-tenant cron scan) ─────
-- Queries: status='active' AND promised_date = {d-2,d-1,today}
--          status='active' AND promised_date < today
-- A composite (status, promised_date) keeps the index small and hot.
CREATE INDEX IF NOT EXISTS idx_payment_promises_status_date
  ON public.payment_promises (status, promised_date);

-- ─── 6. payment_promises: sla-monitor check 4 (tenant-scoped) ───────────────
-- Query: tenant_id=X, status='active', promised_date < threshold
CREATE INDEX IF NOT EXISTS idx_payment_promises_tenant_status_date
  ON public.payment_promises (tenant_id, status, promised_date);

-- ─── 7. case_promises: promise-breach-check breach scan ─────────────────────
-- Query: status='active', promised_date < today
CREATE INDEX IF NOT EXISTS idx_case_promises_status_date
  ON public.case_promises (status, promised_date);

-- ─── 8. case_contacts: sla-monitor inner loops (called N × per config) ──────
-- Queries: case_id=X LIMIT 1
--          case_id=X AND contacted_at >= weekStart  (COUNT)
--          case_id=X AND contacted_at >= promised_date LIMIT 1
CREATE INDEX IF NOT EXISTS idx_case_contacts_case_contacted
  ON public.case_contacts (case_id, contacted_at);

-- ─── 9. ai_handoff_summaries: sla-monitor check 5 ───────────────────────────
-- Query: human_status='waiting', tenant_id=X, created_at < threshold
CREATE INDEX IF NOT EXISTS idx_ai_handoff_tenant_status_created
  ON public.ai_handoff_summaries (tenant_id, human_status, created_at);

-- ─── 10. sla_violations: dedup check (called N × per case per violation) ────
-- Query: case_id=X, violation_type=Y, resolved=false
-- Called once per case per check type → can be O(configs × cases × 5) per run.
CREATE INDEX IF NOT EXISTS idx_sla_violations_dedup
  ON public.sla_violations (case_id, violation_type, resolved);

-- ─── 11. audit_logs: AutoChargeConfigPage "last run" lookup ─────────────────
-- Query: action='cron.overdue_auto_charge' ORDER BY created_at DESC LIMIT 1
-- existing idx_audit_created covers ORDER BY created_at, but a filtered scan
-- on action first is O(1) with this compound index.
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
  ON public.audit_logs (action, created_at DESC);

-- ─── 12. asaas_payments: AutoChargeConfigPage PIX-yesterday count ────────────
-- Query: tenant_id=X, tipo='avista', criado_em >= yesterday
-- existing idx_asaas_payments_tenant_created covers (tenant_id, criado_em)
-- but adding tipo avoids a heap fetch for the WHERE tipo='avista' filter.
CREATE INDEX IF NOT EXISTS idx_asaas_payments_tenant_tipo_created
  ON public.asaas_payments (tenant_id, tipo, criado_em DESC);
