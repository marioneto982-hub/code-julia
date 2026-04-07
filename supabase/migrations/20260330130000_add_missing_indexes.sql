-- ═══════════════════════════════════════════════════════════════════
-- Missing Indexes — FK columns and high-frequency filter columns
-- All use IF NOT EXISTS to be idempotent.
-- ═══════════════════════════════════════════════════════════════════

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 1: collection_queue
-- Polled every minute by rule/queue processors — all FK columns indexed.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_collection_queue_tenant_status
  ON public.collection_queue (tenant_id, status, next_action_at);
CREATE INDEX IF NOT EXISTS idx_collection_queue_case
  ON public.collection_queue (case_id);
CREATE INDEX IF NOT EXISTS idx_collection_queue_debtor
  ON public.collection_queue (debtor_id);
CREATE INDEX IF NOT EXISTS idx_collection_queue_rule
  ON public.collection_queue (rule_id)
  WHERE rule_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_collection_queue_assigned
  ON public.collection_queue (assigned_to)
  WHERE assigned_to IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_collection_queue_debt
  ON public.collection_queue (debt_id)
  WHERE debt_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 1: negotiations
-- Core CRM workflow — heavily queried by debtor, case and status.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_negotiations_case
  ON public.negotiations (case_id);
CREATE INDEX IF NOT EXISTS idx_negotiations_tenant_status
  ON public.negotiations (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_negotiations_debtor
  ON public.negotiations (debtor_id);
CREATE INDEX IF NOT EXISTS idx_negotiations_debt
  ON public.negotiations (debt_id)
  WHERE debt_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 1: payments
-- Financial records — queried by tenant, negotiation and due_date.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_payments_tenant_status_due
  ON public.payments (tenant_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_payments_negotiation
  ON public.payments (negotiation_id);
CREATE INDEX IF NOT EXISTS idx_payments_debt
  ON public.payments (debt_id)
  WHERE debt_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 1: portfolios
-- Base join for almost every tenant-scoped query.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_portfolios_tenant
  ON public.portfolios (tenant_id);

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 2: debts
-- Missing portfolio_id FK index.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_debts_portfolio
  ON public.debts (portfolio_id)
  WHERE portfolio_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 2: contacts
-- All FK columns + tenant for RLS performance.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_contacts_tenant
  ON public.contacts (tenant_id);
CREATE INDEX IF NOT EXISTS idx_contacts_debtor
  ON public.contacts (debtor_id);
CREATE INDEX IF NOT EXISTS idx_contacts_debt
  ON public.contacts (debt_id)
  WHERE debt_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_agent_user
  ON public.contacts (agent_user_id)
  WHERE agent_user_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 2: case_* sub-tables — tenant_id gaps
-- RLS evaluates tenant_id on every query but none have tenant index.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_case_notes_tenant
  ON public.case_notes (tenant_id);

CREATE INDEX IF NOT EXISTS idx_case_documents_tenant
  ON public.case_documents (tenant_id);

CREATE INDEX IF NOT EXISTS idx_case_boletos_tenant
  ON public.case_boletos (tenant_id);

CREATE INDEX IF NOT EXISTS idx_case_approvals_tenant
  ON public.case_approvals (tenant_id);

CREATE INDEX IF NOT EXISTS idx_case_negotiations_tenant
  ON public.case_negotiations (tenant_id);

CREATE INDEX IF NOT EXISTS idx_case_stage_history_tenant
  ON public.case_stage_history (tenant_id);

CREATE INDEX IF NOT EXISTS idx_case_tasks_tenant
  ON public.case_tasks (tenant_id);

-- case_contacts: also missing debtor_id and debt_id FK indexes
CREATE INDEX IF NOT EXISTS idx_case_contacts_tenant
  ON public.case_contacts (tenant_id);
CREATE INDEX IF NOT EXISTS idx_case_contacts_debtor
  ON public.case_contacts (debtor_id)
  WHERE debtor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_case_contacts_debt
  ON public.case_contacts (debt_id)
  WHERE debt_id IS NOT NULL;

-- case_tasks: also index assigned_to for "my tasks" queries
CREATE INDEX IF NOT EXISTS idx_case_tasks_assigned
  ON public.case_tasks (assigned_to)
  WHERE assigned_to IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 2: negotiation_events + negotiation_agreements
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_neg_events_tenant
  ON public.negotiation_events (tenant_id);

-- trail_id already indexed; proposal_id missing
CREATE INDEX IF NOT EXISTS idx_neg_agreements_proposal
  ON public.negotiation_agreements (proposal_id)
  WHERE proposal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_neg_agreements_trail
  ON public.negotiation_agreements (trail_id)
  WHERE trail_id IS NOT NULL;

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 2: team_members
-- Used in RLS policy via subquery on team_id.
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_team_members_team
  ON public.team_members (team_id);

-- ──────────────────────────────────────────────────────────────────
-- PRIORITY 3: portfolio_imports
-- ──────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_portfolio_imports_tenant_status
  ON public.portfolio_imports (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_portfolio_imports_portfolio
  ON public.portfolio_imports (portfolio_id)
  WHERE portfolio_id IS NOT NULL;
