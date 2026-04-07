-- ═══════════════════════════════════════════════════════════════════
-- Partial Indexes — High-Volume Tables
--
-- Why partial indexes? They index only the rows matching the WHERE
-- clause, making them smaller, faster to scan, and cheaper to maintain
-- than full indexes. Critical for tables that grow continuously in
-- production and are always filtered by the same predicates.
-- ═══════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────────────────────────
-- collection_cases — 24 SELECT queries, all filter deleted_at IS NULL
-- Most queries also filter by tenant_id + stage or assigned_to.
-- ──────────────────────────────────────────────────────────────────

-- Base: all active cases per tenant (covers every list query)
CREATE INDEX IF NOT EXISTS idx_cases_active_tenant
  ON public.collection_cases (tenant_id, created_at DESC)
  WHERE deleted_at IS NULL;

-- Stage filter: "cases in stage X for tenant Y" (the most common query)
CREATE INDEX IF NOT EXISTS idx_cases_active_tenant_stage
  ON public.collection_cases (tenant_id, stage)
  WHERE deleted_at IS NULL;

-- Assigned operator filter: "my cases" (operator dashboard)
CREATE INDEX IF NOT EXISTS idx_cases_active_assigned
  ON public.collection_cases (tenant_id, assigned_to)
  WHERE deleted_at IS NULL AND assigned_to IS NOT NULL;

-- Portfolio filter: "cases in wallet W" (portfolio detail page)
CREATE INDEX IF NOT EXISTS idx_cases_active_portfolio
  ON public.collection_cases (tenant_id, portfolio_id)
  WHERE deleted_at IS NULL AND portfolio_id IS NOT NULL;

-- Score-based dialing queue sort (high recovery_score first)
CREATE INDEX IF NOT EXISTS idx_cases_active_score
  ON public.collection_cases (tenant_id, recovery_score DESC)
  WHERE deleted_at IS NULL;

-- ──────────────────────────────────────────────────────────────────
-- debtors — all active debtor lookups
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_debtors_active_tenant
  ON public.debtors (tenant_id)
  WHERE deleted_at IS NULL;

-- Document number search (debtor lookup by CPF/CNPJ)
CREATE INDEX IF NOT EXISTS idx_debtors_active_document
  ON public.debtors (document_number)
  WHERE deleted_at IS NULL;

-- ──────────────────────────────────────────────────────────────────
-- debts — active debts only; soft-deleted debts excluded from all
-- financial calculations and agreement generation
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_debts_active_debtor
  ON public.debts (debtor_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_debts_active_tenant_status
  ON public.debts (tenant_id, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_debts_active_portfolio
  ON public.debts (portfolio_id)
  WHERE deleted_at IS NULL AND portfolio_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- portfolios — active portfolios only (base join for tenant queries)
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_portfolios_active_tenant
  ON public.portfolios (tenant_id)
  WHERE deleted_at IS NULL;

-- ──────────────────────────────────────────────────────────────────
-- collection_queue — polled every minute; only pending items matter
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_queue_pending_tenant
  ON public.collection_queue (tenant_id, next_action_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_queue_pending_assigned
  ON public.collection_queue (assigned_to, next_action_at)
  WHERE status = 'pending' AND assigned_to IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- boletos — active boletos awaiting payment (cron + webhook)
-- Already has idx_boletos_overdue(status, due_date) WHERE status IN
-- ('issued','sent') — complement with tenant filter.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_boletos_active_tenant
  ON public.boletos (tenant_id, due_date)
  WHERE status IN ('issued', 'sent', 'viewed');

-- ──────────────────────────────────────────────────────────────────
-- case_promises — active promises for breach-check cron (runs daily)
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_promises_active_due
  ON public.case_promises (tenant_id, promised_date)
  WHERE status = 'active';

-- ──────────────────────────────────────────────────────────────────
-- payment_promises — active promises for promise-reminder cron
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_payment_promises_active
  ON public.payment_promises (case_id, promised_date)
  WHERE status = 'active';

-- ──────────────────────────────────────────────────────────────────
-- negotiation_trails — active trails (no_negotiation excluded from
-- most workflow queries)
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_trails_active_tenant
  ON public.negotiation_trails (tenant_id, last_activity_at DESC)
  WHERE status != 'no_negotiation' AND closed_at IS NULL;

-- ──────────────────────────────────────────────────────────────────
-- signed_agreements — pending signature (awaiting review / signing)
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_agreements_pending_tenant
  ON public.signed_agreements (tenant_id, criado_em DESC)
  WHERE status NOT IN ('assinado', 'recusado', 'cancelado');

-- ──────────────────────────────────────────────────────────────────
-- message_queue — unprocessed messages (process-message-queue cron)
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_msg_queue_pending
  ON public.message_queue (tenant_id, created_at ASC)
  WHERE status = 'pending';

-- ──────────────────────────────────────────────────────────────────
-- rule_executions — pending rule executions for scheduler
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_rule_executions_pending
  ON public.rule_executions (tenant_id, scheduled_for)
  WHERE status = 'pending';
