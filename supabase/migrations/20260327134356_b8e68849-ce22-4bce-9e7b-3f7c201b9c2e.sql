
-- Mass dispatch campaigns
CREATE TABLE public.mass_dispatch_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  name TEXT NOT NULL DEFAULT '',
  template_id UUID REFERENCES public.message_templates(id),
  template_content TEXT NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id),
  filters JSONB DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  total_recipients INTEGER DEFAULT 0,
  sent_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  blocked_count INTEGER DEFAULT 0,
  daily_limit INTEGER DEFAULT 10,
  interval_seconds INTEGER DEFAULT 30,
  created_at TIMESTAMPTZ DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_by UUID
);

ALTER TABLE public.mass_dispatch_campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can manage campaigns" ON public.mass_dispatch_campaigns
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Mass dispatch logs per recipient
CREATE TABLE public.mass_dispatch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.mass_dispatch_campaigns(id),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id),
  case_id UUID REFERENCES public.collection_cases(id),
  phone TEXT,
  message_sent TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  failure_reason TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.mass_dispatch_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can view dispatch logs" ON public.mass_dispatch_logs
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

ALTER PUBLICATION supabase_realtime ADD TABLE public.mass_dispatch_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.mass_dispatch_campaigns;
