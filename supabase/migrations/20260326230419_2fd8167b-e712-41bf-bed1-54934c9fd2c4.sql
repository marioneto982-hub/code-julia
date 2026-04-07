
-- Portfolio assignments (wallet restriction)
CREATE TABLE public.portfolio_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  user_id UUID NOT NULL,
  portfolio_id UUID REFERENCES public.portfolios(id) ON DELETE CASCADE NOT NULL,
  assigned_by UUID,
  role_in_portfolio TEXT DEFAULT 'operator' CHECK (role_in_portfolio IN ('supervisor', 'operator')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  removed_at TIMESTAMPTZ,
  UNIQUE(user_id, portfolio_id)
);
ALTER TABLE public.portfolio_assignments ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_portfolio_assignments_user ON public.portfolio_assignments(user_id);
CREATE INDEX idx_portfolio_assignments_portfolio ON public.portfolio_assignments(portfolio_id);

CREATE POLICY "Tenant access portfolio assignments" ON public.portfolio_assignments FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Invitations
CREATE TABLE public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE NOT NULL,
  email TEXT NOT NULL,
  role public.app_role NOT NULL DEFAULT 'operator',
  full_name TEXT,
  token UUID NOT NULL DEFAULT gen_random_uuid(),
  invited_by UUID,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '72 hours'),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, email, status)
);
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant access invitations" ON public.invitations FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Function to check portfolio access
CREATE OR REPLACE FUNCTION public.has_portfolio_access(_user_id UUID, _portfolio_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.portfolio_assignments
    WHERE user_id = _user_id AND portfolio_id = _portfolio_id AND removed_at IS NULL
  )
  OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('super_admin', 'tenant_admin', 'auditor')
  )
$$;
