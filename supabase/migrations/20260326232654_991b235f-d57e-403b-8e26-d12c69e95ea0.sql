
CREATE TYPE import_batch_status AS ENUM ('pending', 'processing', 'partially_done', 'done', 'cancelled', 'error');
CREATE TYPE validation_status_type AS ENUM ('valid', 'alert', 'invalid');
CREATE TYPE duplication_status_type AS ENUM ('new', 'exact_duplicate', 'possible_duplicate', 'conflict');
CREATE TYPE import_strategy_type AS ENUM ('create_new', 'update_debtor', 'consolidate_debt', 'mark_conflict', 'ignore_duplicate', 'skipped');
CREATE TYPE data_quality_flag AS ENUM ('high', 'medium', 'low');
CREATE TYPE conflict_decision_type AS ENUM ('update_existing', 'create_new_case', 'ignore', 'manual_merge');

CREATE TABLE import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  imported_by UUID,
  portfolio_id UUID REFERENCES portfolios(id),
  file_name TEXT NOT NULL,
  file_hash TEXT,
  total_rows INTEGER DEFAULT 0,
  valid_rows INTEGER DEFAULT 0,
  alert_rows INTEGER DEFAULT 0,
  invalid_rows INTEGER DEFAULT 0,
  duplicate_rows INTEGER DEFAULT 0,
  conflict_rows INTEGER DEFAULT 0,
  imported_rows INTEGER DEFAULT 0,
  global_strategy import_strategy_type DEFAULT 'create_new',
  status import_batch_status DEFAULT 'pending',
  column_mapping JSONB,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE import_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  row_number INTEGER NOT NULL,
  raw_data JSONB,
  mapped_data JSONB,
  validation_status validation_status_type DEFAULT 'valid',
  duplication_status duplication_status_type DEFAULT 'new',
  strategy_applied import_strategy_type,
  data_quality_score INTEGER DEFAULT 100,
  data_quality_flag data_quality_flag DEFAULT 'high',
  errors JSONB DEFAULT '[]'::jsonb,
  resulting_case_id UUID,
  resulting_debtor_id UUID,
  resulting_debt_id UUID,
  processed BOOLEAN DEFAULT false,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE import_conflict_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_row_id UUID NOT NULL REFERENCES import_rows(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  reviewed_by UUID,
  decision conflict_decision_type,
  notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_conflict_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access import_batches" ON import_batches FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access import_rows" ON import_rows FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE POLICY "Tenant access import_conflict_reviews" ON import_conflict_reviews FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

CREATE INDEX idx_import_rows_batch ON import_rows(batch_id);
CREATE INDEX idx_import_rows_validation ON import_rows(validation_status);
CREATE INDEX idx_import_batches_tenant ON import_batches(tenant_id);
CREATE INDEX idx_import_batches_status ON import_batches(status);

CREATE TRIGGER update_import_batches_updated_at BEFORE UPDATE ON import_batches
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER PUBLICATION supabase_realtime ADD TABLE import_batches;
