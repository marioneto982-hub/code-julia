
-- Add negotiation_phase to ai_sessions for real-time dashboard tracking
ALTER TABLE public.ai_sessions ADD COLUMN IF NOT EXISTS negotiation_phase integer DEFAULT 1;
COMMENT ON COLUMN public.ai_sessions.negotiation_phase IS 'Current negotiation phase: 1=Abordagem, 2=Confirmação, 3=Apresentação, 4=Negociação, 5=Fechamento';

-- Add google_calendar_event_id to case_promises for calendar integration
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS google_calendar_event_id text;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS reminder_sent boolean DEFAULT false;
ALTER TABLE public.case_promises ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

-- Create table for Google OAuth refresh tokens (per tenant)
CREATE TABLE IF NOT EXISTS public.google_oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants(id) NOT NULL,
  access_token text NOT NULL,
  refresh_token text NOT NULL,
  token_expiry timestamptz NOT NULL,
  calendar_id text DEFAULT 'primary',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(tenant_id)
);

ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant users can manage own tokens" ON public.google_oauth_tokens
  FOR ALL TO authenticated
  USING (tenant_id = public.get_user_tenant_id(auth.uid()))
  WITH CHECK (tenant_id = public.get_user_tenant_id(auth.uid()));

-- Enable realtime for ai_sessions to power the dashboard
ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_sessions;
