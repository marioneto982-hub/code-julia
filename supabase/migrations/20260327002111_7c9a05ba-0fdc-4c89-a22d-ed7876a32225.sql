
DO $$ BEGIN CREATE TYPE boleto_context_type AS ENUM ('agreement_installment','agreement_entry','payment_promise','upfront_proposal','debt_direct'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_v2_status AS ENUM ('draft','issued','sent','viewed','paid','partially_paid','overdue','cancelled','replaced','reissued'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_paid_channel AS ENUM ('boleto','pix','bank_transfer','cash','card','other'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_integration_status AS ENUM ('not_sent','pending','success','failed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_event_type AS ENUM ('created','issued','sent','viewed','paid','partially_paid','overdue_detected','cancelled','replaced','reissued','alert_sent','collection_reentry_triggered','integration_attempted','integration_succeeded','integration_failed','payment_confirmed_manually','payment_reversed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_performer_type AS ENUM ('human','system','integration'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE boleto_alert_channel AS ENUM ('whatsapp','email','sms','all'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS boletos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boleto_number text NOT NULL UNIQUE,
  case_id uuid NOT NULL REFERENCES collection_cases(id),
  debtor_id uuid NOT NULL REFERENCES debtors(id),
  context_type boleto_context_type NOT NULL,
  agreement_id uuid,
  installment_id uuid,
  promise_id uuid,
  proposal_id uuid,
  debt_id uuid REFERENCES debts(id),
  status boleto_v2_status NOT NULL DEFAULT 'draft',
  value numeric(15,2) NOT NULL,
  original_value numeric(15,2) NOT NULL,
  interest_value numeric(15,2) DEFAULT 0,
  fine_value numeric(15,2) DEFAULT 0,
  discount_value numeric(15,2) DEFAULT 0,
  due_date date NOT NULL,
  issue_date date,
  paid_at timestamptz,
  paid_value numeric(15,2),
  paid_channel boleto_paid_channel,
  payment_proof_path text,
  bank_code text,
  bank_reference text,
  barcode text,
  digitable_line text,
  pix_key text,
  pdf_path text,
  sent_at timestamptz,
  sent_via text,
  sent_by uuid,
  viewed_at timestamptz,
  overdue_since date,
  overdue_days integer,
  cancelled_at timestamptz,
  cancellation_reason text,
  cancelled_by uuid,
  replaced_by uuid REFERENCES boletos(id),
  replaces uuid REFERENCES boletos(id),
  alert_sent_3d boolean DEFAULT false,
  alert_sent_1d boolean DEFAULT false,
  alert_sent_due_day boolean DEFAULT false,
  alert_sent_overdue_1d boolean DEFAULT false,
  alert_sent_overdue_3d boolean DEFAULT false,
  alert_sent_overdue_7d boolean DEFAULT false,
  collection_reentry_triggered boolean DEFAULT false,
  collection_reentry_at timestamptz,
  issued_by uuid NOT NULL,
  integration_status boleto_integration_status DEFAULT 'not_sent',
  integration_payload jsonb,
  integration_response jsonb,
  integration_error text,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS boleto_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boleto_id uuid NOT NULL REFERENCES boletos(id),
  event_type boleto_event_type NOT NULL,
  description text NOT NULL,
  previous_status text,
  new_status text,
  performed_by uuid,
  performer_type boleto_performer_type DEFAULT 'human',
  metadata jsonb DEFAULT '{}'::jsonb,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS boleto_alert_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES tenants(id),
  alert_3d_before_due boolean DEFAULT true,
  alert_1d_before_due boolean DEFAULT true,
  alert_on_due_day boolean DEFAULT true,
  alert_1d_after_overdue boolean DEFAULT true,
  alert_3d_after_overdue boolean DEFAULT true,
  alert_7d_after_overdue boolean DEFAULT true,
  alert_channel boleto_alert_channel DEFAULT 'whatsapp',
  collection_reentry_after_days integer DEFAULT 3,
  updated_by uuid,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE boletos ENABLE ROW LEVEL SECURITY;
ALTER TABLE boleto_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE boleto_alert_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access boletos" ON boletos FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant read boleto_events" ON boleto_events FOR SELECT TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant insert boleto_events" ON boleto_events FOR INSERT TO authenticated
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access boleto_alert_config" ON boleto_alert_config FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_boletos_case ON boletos(case_id);
CREATE INDEX idx_boletos_debtor ON boletos(debtor_id);
CREATE INDEX idx_boletos_status ON boletos(status);
CREATE INDEX idx_boletos_due_date ON boletos(due_date);
CREATE INDEX idx_boletos_tenant ON boletos(tenant_id);
CREATE INDEX idx_boletos_overdue ON boletos(status, due_date) WHERE status IN ('issued', 'sent');
CREATE INDEX idx_boleto_events_boleto ON boleto_events(boleto_id);

CREATE TRIGGER set_boletos_updated_at BEFORE UPDATE ON boletos
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE FUNCTION generate_boleto_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_year text;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM boletos WHERE tenant_id = p_tenant_id;
  RETURN 'BOL-' || v_year || '-' || lpad(v_count::text, 6, '0');
END;
$$;

ALTER PUBLICATION supabase_realtime ADD TABLE boletos;
ALTER PUBLICATION supabase_realtime ADD TABLE boleto_events;
