
-- Enums for integration system
CREATE TYPE public.integration_type AS ENUM (
  'messaging_whatsapp', 'messaging_email', 'telephony',
  'data_enrichment', 'boleto_generation', 'electronic_signature'
);

CREATE TYPE public.integration_status AS ENUM ('active', 'inactive', 'circuit_open', 'error');

CREATE TYPE public.integration_log_status AS ENUM ('success', 'failed', 'timeout', 'circuit_open', 'retrying');

CREATE TYPE public.integration_error_category AS ENUM (
  'network', 'auth', 'rate_limit', 'validation', 'provider_error', 'timeout', 'unknown'
);

CREATE TYPE public.integration_trigger_type AS ENUM ('human', 'system', 'ai', 'cron');

-- Integration Configs
CREATE TABLE public.integration_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  integration_type public.integration_type NOT NULL,
  active_adapter TEXT NOT NULL DEFAULT 'mock',
  status public.integration_status NOT NULL DEFAULT 'inactive',
  is_mock BOOLEAN NOT NULL DEFAULT true,
  max_retries INTEGER NOT NULL DEFAULT 3,
  timeout_seconds INTEGER NOT NULL DEFAULT 30,
  circuit_breaker_threshold INTEGER NOT NULL DEFAULT 5,
  circuit_breaker_open_until TIMESTAMPTZ,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_success_at TIMESTAMPTZ,
  last_failure_at TIMESTAMPTZ,
  last_failure_error TEXT,
  config_params JSONB,
  privacy_mask_fields TEXT[] DEFAULT ARRAY['phone', 'cpf', 'email'],
  credentials_configured BOOLEAN NOT NULL DEFAULT false,
  webhook_url TEXT,
  webhook_verified BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID,
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, integration_type)
);

ALTER TABLE public.integration_configs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin can manage integration configs"
  ON public.integration_configs FOR ALL TO authenticated
  USING (
    tenant_id = public.get_user_tenant_id(auth.uid())
    AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'tenant_admin'))
  )
  WITH CHECK (
    tenant_id = public.get_user_tenant_id(auth.uid())
    AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'tenant_admin'))
  );

-- Integration Logs
CREATE TABLE public.integration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  log_number TEXT NOT NULL UNIQUE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  integration_type TEXT NOT NULL,
  adapter_used TEXT NOT NULL,
  is_mock BOOLEAN NOT NULL,
  method_called TEXT NOT NULL,
  status public.integration_log_status NOT NULL,
  http_status_code INTEGER,
  duration_ms INTEGER,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL,
  next_retry_at TIMESTAMPTZ,
  request_payload JSONB,
  response_payload JSONB,
  error_code TEXT,
  error_message TEXT,
  error_category public.integration_error_category,
  case_id UUID,
  debtor_id UUID,
  reference_entity_type TEXT,
  reference_entity_id UUID,
  triggered_by UUID,
  triggered_by_type public.integration_trigger_type NOT NULL,
  edge_function_name TEXT NOT NULL,
  request_id TEXT,
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin and auditor can read integration logs"
  ON public.integration_logs FOR SELECT TO authenticated
  USING (
    tenant_id = public.get_user_tenant_id(auth.uid())
    AND (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'tenant_admin') OR public.has_role(auth.uid(), 'auditor'))
  );

-- Webhook Events
CREATE TABLE public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_type TEXT NOT NULL,
  adapter TEXT NOT NULL,
  event_type TEXT NOT NULL,
  raw_payload JSONB NOT NULL,
  processed BOOLEAN NOT NULL DEFAULT false,
  processed_at TIMESTAMPTZ,
  processing_result JSONB,
  processing_error TEXT,
  hmac_valid BOOLEAN NOT NULL,
  source_ip TEXT,
  tenant_id UUID,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
-- No direct access to webhook_events — only via Edge Functions with service_role

-- Indexes
CREATE INDEX idx_integration_configs_tenant ON public.integration_configs(tenant_id);
CREATE INDEX idx_integration_logs_tenant_occurred ON public.integration_logs(tenant_id, occurred_at DESC);
CREATE INDEX idx_integration_logs_status ON public.integration_logs(status, occurred_at DESC);
CREATE INDEX idx_integration_logs_type ON public.integration_logs(integration_type, occurred_at DESC);
CREATE INDEX idx_integration_logs_case ON public.integration_logs(case_id) WHERE case_id IS NOT NULL;
CREATE INDEX idx_webhook_events_unprocessed ON public.webhook_events(processed, received_at) WHERE processed = false;

-- Log number generator
CREATE OR REPLACE FUNCTION public.generate_integration_log_number(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_count INTEGER;
  v_year TEXT;
BEGIN
  v_year := to_char(now(), 'YYYY');
  SELECT count(*) + 1 INTO v_count FROM integration_logs WHERE tenant_id = p_tenant_id;
  RETURN 'INT-' || v_year || '-' || lpad(v_count::text, 7, '0');
END;
$$;
