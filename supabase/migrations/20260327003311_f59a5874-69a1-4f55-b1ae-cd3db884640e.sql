
-- Dashboard snapshot cache table
CREATE TABLE IF NOT EXISTS public.dashboard_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  portfolio_id uuid REFERENCES public.portfolios(id),
  snapshot_type text NOT NULL CHECK (snapshot_type IN ('executive', 'operational', 'wallet')),
  period_key text NOT NULL,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, portfolio_id, snapshot_type, period_key)
);

ALTER TABLE public.dashboard_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access dashboard_snapshots"
  ON public.dashboard_snapshots FOR ALL TO authenticated
  USING (tenant_id = get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Function: Executive summary metrics
CREATE OR REPLACE FUNCTION public.get_executive_summary(p_tenant_id uuid, p_date_from timestamptz DEFAULT now() - interval '30 days', p_date_to timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'total_portfolio_value', COALESCE((SELECT sum(d.total_amount) FROM debts d WHERE d.tenant_id = p_tenant_id AND d.status != 'quitada'), 0),
    'total_recovered', COALESCE((SELECT sum(b.paid_value) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'paid' AND b.paid_at BETWEEN p_date_from AND p_date_to), 0),
    'active_cases', (SELECT count(*) FROM collection_cases cc WHERE cc.tenant_id = p_tenant_id AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')),
    'active_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'),
    'active_agreements_value', COALESCE((SELECT sum(ca.total_value) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'active'), 0),
    'broken_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'broken' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'completed_agreements', (SELECT count(*) FROM case_agreements ca WHERE ca.tenant_id = p_tenant_id AND ca.status = 'completed' AND ca.created_at BETWEEN p_date_from AND p_date_to),
    'active_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'),
    'active_promises_value', COALESCE((SELECT sum(cp.promised_value) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active'), 0),
    'broken_promises', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'broken' AND cp.created_at BETWEEN p_date_from AND p_date_to),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'today_contacts', (SELECT count(*) FROM case_contacts cc2 WHERE cc2.tenant_id = p_tenant_id AND cc2.contacted_at::date = CURRENT_DATE)
  ) INTO result;
  RETURN result;
END;
$$;

-- Function: Cases by stage (recovery funnel)
CREATE OR REPLACE FUNCTION public.get_recovery_funnel(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cc.stage, count(*) as case_count,
      COALESCE(sum(d.total_amount), 0) as total_value
    FROM collection_cases cc
    LEFT JOIN debts d ON d.case_id = cc.id AND d.tenant_id = p_tenant_id
    WHERE cc.tenant_id = p_tenant_id
      AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao')
    GROUP BY cc.stage
    ORDER BY case_count DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Aging analysis
CREATE OR REPLACE FUNCTION public.get_aging_analysis(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT
      CASE
        WHEN d.days_overdue BETWEEN 1 AND 30 THEN '1-30'
        WHEN d.days_overdue BETWEEN 31 AND 60 THEN '31-60'
        WHEN d.days_overdue BETWEEN 61 AND 90 THEN '61-90'
        WHEN d.days_overdue BETWEEN 91 AND 180 THEN '91-180'
        WHEN d.days_overdue BETWEEN 181 AND 360 THEN '181-360'
        WHEN d.days_overdue > 360 THEN '360+'
        ELSE '0'
      END as bucket,
      count(*) as case_count,
      COALESCE(sum(d.total_amount), 0) as total_value
    FROM debts d
    WHERE d.tenant_id = p_tenant_id AND d.status != 'quitada'
    GROUP BY bucket
    ORDER BY min(d.days_overdue)
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Wallet productivity
CREATE OR REPLACE FUNCTION public.get_wallet_productivity(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT p.id, p.name,
      (SELECT count(*) FROM collection_cases cc WHERE cc.portfolio_id = p.id AND cc.tenant_id = p_tenant_id) as active_cases,
      COALESCE((SELECT sum(d2.total_amount) FROM debts d2 JOIN collection_cases cc2 ON cc2.id = d2.case_id WHERE cc2.portfolio_id = p.id AND d2.tenant_id = p_tenant_id), 0) as total_value,
      COALESCE((SELECT sum(b.paid_value) FROM boletos b JOIN collection_cases cc3 ON cc3.id = b.case_id WHERE cc3.portfolio_id = p.id AND b.tenant_id = p_tenant_id AND b.status = 'paid'), 0) as recovered_value
    FROM portfolios p
    WHERE p.tenant_id = p_tenant_id AND p.deleted_at IS NULL
    ORDER BY total_value DESC
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Operational alerts
CREATE OR REPLACE FUNCTION public.get_operational_alerts(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'promises_due_today', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active' AND cp.promised_date = CURRENT_DATE),
    'promises_overdue', (SELECT count(*) FROM case_promises cp WHERE cp.tenant_id = p_tenant_id AND cp.status = 'active' AND cp.promised_date < CURRENT_DATE),
    'boletos_due_today', (SELECT count(*) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status IN ('sent', 'issued') AND b.due_date = CURRENT_DATE),
    'boletos_overdue_recent', (SELECT count(*) FROM boletos b WHERE b.tenant_id = p_tenant_id AND b.status = 'overdue' AND b.overdue_days <= 7),
    'pending_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending'),
    'urgent_approvals', (SELECT count(*) FROM approval_requests_v2 ar WHERE ar.tenant_id = p_tenant_id AND ar.status = 'pending' AND ar.deadline_at < now() + interval '12 hours'),
    'overdue_tasks', (SELECT count(*) FROM case_tasks ct WHERE ct.tenant_id = p_tenant_id AND ct.status = 'open' AND ct.due_at < now()),
    'cases_without_contact_7d', (SELECT count(*) FROM collection_cases cc WHERE cc.tenant_id = p_tenant_id AND cc.stage NOT IN ('encerrado', 'encerrado_sem_recuperacao') AND cc.last_contact_at < now() - interval '7 days')
  ) INTO result;
  RETURN result;
END;
$$;

-- Function: Promises due today
CREATE OR REPLACE FUNCTION public.get_promises_due_today(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT cp.id, cp.case_id, cp.promised_value, cp.promised_date, cp.status,
      cc.debtor_name, cc.case_number,
      CASE WHEN cp.promised_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM case_promises cp
    JOIN collection_cases cc ON cc.id = cp.case_id
    WHERE cp.tenant_id = p_tenant_id
      AND cp.status = 'active'
      AND cp.promised_date <= CURRENT_DATE
    ORDER BY cp.promised_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Function: Boletos due today
CREATE OR REPLACE FUNCTION public.get_boletos_due_today(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = 'public'
AS $$
DECLARE
  result jsonb;
BEGIN
  SELECT jsonb_agg(row_to_json(t)) INTO result
  FROM (
    SELECT b.id, b.boleto_number, b.case_id, b.value, b.due_date, b.status, b.sent_via,
      b.alert_sent_due_day,
      cc.debtor_name, cc.case_number,
      CASE WHEN b.due_date < CURRENT_DATE THEN true ELSE false END as is_overdue
    FROM boletos b
    JOIN collection_cases cc ON cc.id = b.case_id
    WHERE b.tenant_id = p_tenant_id
      AND b.status IN ('sent', 'issued', 'overdue')
      AND b.due_date <= CURRENT_DATE + interval '1 day'
    ORDER BY b.due_date ASC
    LIMIT 50
  ) t;
  RETURN COALESCE(result, '[]'::jsonb);
END;
$$;

-- Indexes for dashboard performance
CREATE INDEX IF NOT EXISTS idx_collection_cases_tenant_stage ON collection_cases(tenant_id, stage);
CREATE INDEX IF NOT EXISTS idx_debts_tenant_status ON debts(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_boletos_tenant_status_due ON boletos(tenant_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_case_promises_tenant_status_date ON case_promises(tenant_id, status, promised_date);
CREATE INDEX IF NOT EXISTS idx_case_agreements_tenant_status ON case_agreements(tenant_id, status);

-- Enable realtime for dashboard_snapshots
ALTER PUBLICATION supabase_realtime ADD TABLE public.dashboard_snapshots;
