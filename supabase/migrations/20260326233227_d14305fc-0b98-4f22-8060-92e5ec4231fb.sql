
-- Add new stage values to case_stage enum
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'imported';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'em_validacao_cadastral';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'pronto_para_contato';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'primeira_tentativa';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'contato_estabelecido';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'promessa_de_pagamento';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'aguardando_pagamento';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'pago_parcial';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'pago_total';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'quebra_de_acordo';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'sem_resposta';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'contato_invalido';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'recusa_de_reconhecimento';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'contestacao';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'escalado_humano';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'escalado_supervisor';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'encerrado_sem_recuperacao';
ALTER TYPE case_stage ADD VALUE IF NOT EXISTS 'encerrado_com_recuperacao';

-- Add channel types
ALTER TYPE channel_type ADD VALUE IF NOT EXISTS 'in_person';
ALTER TYPE channel_type ADD VALUE IF NOT EXISTS 'other';

-- New enums
CREATE TYPE contact_result_type AS ENUM ('answered', 'no_answer', 'voicemail', 'invalid_number', 'refused', 'other');
CREATE TYPE proposal_status AS ENUM ('sent', 'accepted', 'refused', 'expired');
CREATE TYPE promise_status AS ENUM ('active', 'fulfilled', 'broken', 'cancelled');
CREATE TYPE agreement_status_type AS ENUM ('active', 'completed', 'broken', 'cancelled');
CREATE TYPE installment_status AS ENUM ('open', 'paid', 'overdue', 'cancelled');
CREATE TYPE boleto_status AS ENUM ('generated', 'paid', 'expired', 'cancelled');
CREATE TYPE case_document_type AS ENUM ('contract', 'notification', 'receipt', 'power_of_attorney', 'other');
CREATE TYPE case_task_status AS ENUM ('open', 'done', 'overdue');
CREATE TYPE case_approval_type AS ENUM ('discount_above_limit', 'non_standard_agreement', 'forced_closure');

-- Extend collection_cases
ALTER TABLE collection_cases
  ADD COLUMN IF NOT EXISTS recovery_score integer DEFAULT 50,
  ADD COLUMN IF NOT EXISTS contact_status text DEFAULT 'never_contacted',
  ADD COLUMN IF NOT EXISTS negotiation_status text DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS tags text[] DEFAULT '{}';

-- Case contacts
CREATE TABLE case_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  channel channel_type NOT NULL,
  result contact_result_type NOT NULL DEFAULT 'other',
  contacted_at timestamptz NOT NULL DEFAULT now(),
  duration_seconds integer,
  summary text,
  next_followup_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case negotiations (proposals)
CREATE TABLE case_negotiations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  proposed_value numeric(15,2) NOT NULL,
  installments integer DEFAULT 1,
  discount_percent numeric(5,2) DEFAULT 0,
  valid_until date,
  status proposal_status DEFAULT 'sent',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case promises
CREATE TABLE case_promises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  promised_value numeric(15,2) NOT NULL,
  promised_date date NOT NULL,
  status promise_status DEFAULT 'active',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Case agreements
CREATE TABLE case_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  total_value numeric(15,2) NOT NULL,
  installments integer NOT NULL DEFAULT 1,
  installment_value numeric(15,2) NOT NULL,
  signed_at date,
  status agreement_status_type DEFAULT 'active',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case installments
CREATE TABLE case_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  agreement_id uuid NOT NULL REFERENCES case_agreements(id) ON DELETE CASCADE,
  number integer NOT NULL,
  value numeric(15,2) NOT NULL,
  due_date date NOT NULL,
  paid_at date,
  status installment_status DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case boletos
CREATE TABLE case_boletos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  value numeric(15,2) NOT NULL,
  due_date date NOT NULL,
  status boleto_status DEFAULT 'generated',
  paid_at timestamptz,
  barcode text,
  url text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case documents
CREATE TABLE case_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  name text NOT NULL,
  type case_document_type DEFAULT 'other',
  file_path text,
  description text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case tasks
CREATE TABLE case_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  assigned_to uuid,
  due_at timestamptz,
  status case_task_status DEFAULT 'open',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

-- Case notes
CREATE TABLE case_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  content text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case approvals
CREATE TABLE case_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  type case_approval_type NOT NULL,
  requested_by uuid,
  reviewed_by uuid,
  status approval_status DEFAULT 'pending',
  justification text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

-- Case stage history
CREATE TABLE case_stage_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  from_stage text,
  to_stage text NOT NULL,
  changed_by uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Case alerts
CREATE TABLE case_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  case_id uuid NOT NULL REFERENCES collection_cases(id) ON DELETE CASCADE,
  type text NOT NULL,
  message text NOT NULL,
  is_resolved boolean DEFAULT false,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE case_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_negotiations ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_promises ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_boletos ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_alerts ENABLE ROW LEVEL SECURITY;

-- RLS policies - tenant scoped
CREATE POLICY "Tenant access case_contacts" ON case_contacts FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_negotiations" ON case_negotiations FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_promises" ON case_promises FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_agreements" ON case_agreements FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_installments" ON case_installments FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_boletos" ON case_boletos FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_documents" ON case_documents FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_tasks" ON case_tasks FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_notes" ON case_notes FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_approvals" ON case_approvals FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_stage_history" ON case_stage_history FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant access case_alerts" ON case_alerts FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Indexes
CREATE INDEX idx_case_contacts_case ON case_contacts(case_id);
CREATE INDEX idx_case_negotiations_case ON case_negotiations(case_id);
CREATE INDEX idx_case_promises_case ON case_promises(case_id);
CREATE INDEX idx_case_agreements_case ON case_agreements(case_id);
CREATE INDEX idx_case_installments_agreement ON case_installments(agreement_id);
CREATE INDEX idx_case_boletos_case ON case_boletos(case_id);
CREATE INDEX idx_case_documents_case ON case_documents(case_id);
CREATE INDEX idx_case_tasks_case ON case_tasks(case_id);
CREATE INDEX idx_case_notes_case ON case_notes(case_id);
CREATE INDEX idx_case_approvals_case ON case_approvals(case_id);
CREATE INDEX idx_case_stage_history_case ON case_stage_history(case_id);
CREATE INDEX idx_case_alerts_case ON case_alerts(case_id);
CREATE INDEX idx_collection_cases_stage ON collection_cases(stage);
CREATE INDEX idx_collection_cases_portfolio ON collection_cases(portfolio_id);

-- Triggers
CREATE TRIGGER set_case_promises_updated_at BEFORE UPDATE ON case_promises
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Enable realtime for case progress
ALTER PUBLICATION supabase_realtime ADD TABLE case_alerts;
