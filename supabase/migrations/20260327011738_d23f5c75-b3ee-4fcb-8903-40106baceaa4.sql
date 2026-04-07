
-- ============================================
-- PART 4: API Keys, Webhooks, AI Memory, SaaS Billing
-- ============================================

-- 1. API Keys
CREATE TABLE public.api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  name TEXT NOT NULL,
  wallet_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  permissions TEXT[] NOT NULL DEFAULT ARRAY['import'],
  rate_limit_per_hour INTEGER DEFAULT 1000,
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  last_used_ip TEXT,
  total_requests INTEGER DEFAULT 0,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_api_keys_hash ON public.api_keys(key_hash);
CREATE INDEX idx_api_keys_company ON public.api_keys(company_id, revoked_at);
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage api_keys" ON public.api_keys FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 2. Outbound Webhook Configs
CREATE TABLE public.outbound_webhook_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID REFERENCES public.portfolios(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret_key_ref TEXT NOT NULL,
  events TEXT[] NOT NULL,
  active BOOLEAN DEFAULT true,
  retry_count INTEGER DEFAULT 3,
  timeout_seconds INTEGER DEFAULT 10,
  created_by UUID NOT NULL,
  company_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.outbound_webhook_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage webhook_configs" ON public.outbound_webhook_configs FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE TRIGGER trg_webhook_configs_updated_at BEFORE UPDATE ON public.outbound_webhook_configs FOR EACH ROW EXECUTE FUNCTION fn_auto_updated_at();

-- 3. Outbound Webhook Deliveries
CREATE TABLE public.outbound_webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id UUID NOT NULL REFERENCES public.outbound_webhook_configs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_id UUID NOT NULL,
  payload JSONB NOT NULL,
  attempt_count INTEGER DEFAULT 0,
  status TEXT DEFAULT 'pending',
  last_http_status INTEGER,
  last_response_body TEXT,
  last_attempt_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_webhook_deliveries_status ON public.outbound_webhook_deliveries(status, next_retry_at);
CREATE INDEX idx_webhook_deliveries_config ON public.outbound_webhook_deliveries(config_id, created_at DESC);
ALTER TABLE public.outbound_webhook_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage webhook_deliveries" ON public.outbound_webhook_deliveries FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 4. AI Debtor Memory
CREATE TABLE public.ai_debtor_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id) ON DELETE CASCADE,
  company_id UUID NOT NULL,
  behavioral_profile TEXT,
  key_facts JSONB DEFAULT '[]'::jsonb,
  preferred_channel TEXT,
  preferred_contact_time TEXT,
  negotiation_style TEXT DEFAULT 'unknown',
  best_offer_accepted_percent DECIMAL(5,2),
  worst_rejection_notes TEXT,
  promises_kept_count INTEGER DEFAULT 0,
  promises_broken_count INTEGER DEFAULT 0,
  total_sessions INTEGER DEFAULT 0,
  last_session_id UUID,
  last_session_summary TEXT,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(debtor_id, company_id)
);
ALTER TABLE public.ai_debtor_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can manage ai_debtor_memory" ON public.ai_debtor_memory FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 5. SaaS Plans
CREATE TABLE public.saas_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  max_active_cases INTEGER,
  max_operators INTEGER,
  max_wallets INTEGER,
  max_imports_per_month INTEGER,
  api_access BOOLEAN DEFAULT false,
  portal_self_service BOOLEAN DEFAULT false,
  sla_module BOOLEAN DEFAULT false,
  commission_module BOOLEAN DEFAULT false,
  ai_sessions_per_month INTEGER,
  price_monthly DECIMAL(10,2),
  price_annual DECIMAL(10,2),
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.saas_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read saas_plans" ON public.saas_plans FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role can manage saas_plans" ON public.saas_plans FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Seed SaaS plans
INSERT INTO public.saas_plans (name, max_active_cases, max_operators, max_wallets, max_imports_per_month, api_access, portal_self_service, sla_module, commission_module, ai_sessions_per_month, price_monthly, price_annual) VALUES
  ('Starter', 500, 3, 5, 10, false, false, false, false, 100, 299.00, 2990.00),
  ('Professional', 5000, 15, 25, 50, true, true, true, true, 1000, 999.00, 9990.00),
  ('Enterprise', NULL, NULL, NULL, NULL, true, true, true, true, NULL, NULL, NULL);

-- 6. Company Subscriptions
CREATE TABLE public.company_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL UNIQUE,
  plan_id UUID NOT NULL REFERENCES public.saas_plans(id),
  status TEXT DEFAULT 'trialing',
  trial_ends_at TIMESTAMPTZ,
  current_period_start DATE NOT NULL DEFAULT CURRENT_DATE,
  current_period_end DATE NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '30 days')::date,
  external_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.company_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read own subscription" ON public.company_subscriptions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role can manage subscriptions" ON public.company_subscriptions FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON public.company_subscriptions FOR EACH ROW EXECUTE FUNCTION fn_auto_updated_at();

-- 7. Usage Metrics
CREATE TABLE public.usage_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  metric_date DATE NOT NULL,
  active_cases_count INTEGER DEFAULT 0,
  operators_count INTEGER DEFAULT 0,
  wallets_count INTEGER DEFAULT 0,
  imports_this_month INTEGER DEFAULT 0,
  ai_sessions_this_month INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(company_id, metric_date)
);
ALTER TABLE public.usage_metrics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read usage_metrics" ON public.usage_metrics FOR SELECT TO authenticated USING (true);
CREATE POLICY "Service role can manage usage_metrics" ON public.usage_metrics FOR ALL TO service_role USING (true) WITH CHECK (true);
