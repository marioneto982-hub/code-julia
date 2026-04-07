
-- Enums for document module
CREATE TYPE public.doc_template_status AS ENUM ('active', 'inactive', 'draft');
CREATE TYPE public.generated_doc_status AS ENUM ('draft', 'pending_approval', 'approved', 'sent', 'signed', 'closed', 'refused', 'superseded');
CREATE TYPE public.doc_send_channel AS ENUM ('whatsapp', 'email', 'sms', 'in_person', 'download');
CREATE TYPE public.doc_event_type AS ENUM ('generated', 'submitted_for_approval', 'approved', 'refused', 'sent', 'viewed_by_debtor', 'signed', 'closed', 'superseded', 'downloaded');
CREATE TYPE public.doc_performer_type AS ENUM ('human', 'system');

-- Document Templates
CREATE TABLE public.document_templates_v2 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  name TEXT NOT NULL,
  document_type TEXT NOT NULL,
  description TEXT,
  status public.doc_template_status NOT NULL DEFAULT 'draft',
  is_default BOOLEAN DEFAULT false,
  requires_approval BOOLEAN DEFAULT false,
  requires_signature BOOLEAN DEFAULT false,
  current_version_id UUID,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.document_templates_v2 ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access document_templates_v2" ON public.document_templates_v2 FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Document Template Versions
CREATE TABLE public.document_template_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.document_templates_v2(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  version_number INTEGER NOT NULL,
  content_html TEXT NOT NULL DEFAULT '',
  header_html TEXT,
  footer_html TEXT,
  variables_used TEXT[] DEFAULT '{}',
  change_summary TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(template_id, version_number)
);

ALTER TABLE public.document_template_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access document_template_versions" ON public.document_template_versions FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Generated Documents
CREATE TABLE public.generated_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  document_number TEXT NOT NULL UNIQUE,
  template_id UUID REFERENCES public.document_templates_v2(id),
  template_version_id UUID REFERENCES public.document_template_versions(id),
  document_type TEXT NOT NULL,
  case_id UUID NOT NULL REFERENCES public.collection_cases(id),
  debtor_id UUID NOT NULL REFERENCES public.debtors(id),
  debt_id UUID,
  agreement_id UUID,
  proposal_id UUID,
  negotiation_trail_id UUID,
  status public.generated_doc_status NOT NULL DEFAULT 'draft',
  content_html TEXT NOT NULL DEFAULT '',
  variables_snapshot JSONB NOT NULL DEFAULT '{}',
  generated_by UUID,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  approval_notes TEXT,
  refused_by UUID,
  refused_at TIMESTAMPTZ,
  refusal_reason TEXT,
  sent_at TIMESTAMPTZ,
  sent_via public.doc_send_channel,
  sent_by UUID,
  signed_at TIMESTAMPTZ,
  signed_confirmation TEXT,
  closed_at TIMESTAMPTZ,
  superseded_by UUID REFERENCES public.generated_documents(id),
  file_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.generated_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant access generated_documents" ON public.generated_documents FOR ALL TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid())) WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Document Events
CREATE TABLE public.document_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id),
  document_id UUID NOT NULL REFERENCES public.generated_documents(id) ON DELETE CASCADE,
  event_type public.doc_event_type NOT NULL,
  description TEXT,
  performed_by UUID,
  performer_type public.doc_performer_type NOT NULL DEFAULT 'human',
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.document_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant read document_events" ON public.document_events FOR SELECT TO authenticated USING (tenant_id = get_user_tenant_id(auth.uid()));
CREATE POLICY "Tenant insert document_events" ON public.document_events FOR INSERT TO authenticated WITH CHECK (tenant_id = get_user_tenant_id(auth.uid()));

-- Indexes
CREATE INDEX idx_generated_documents_case ON public.generated_documents(case_id);
CREATE INDEX idx_generated_documents_status ON public.generated_documents(status);
CREATE INDEX idx_generated_documents_type ON public.generated_documents(document_type);
CREATE INDEX idx_document_events_doc ON public.document_events(document_id);
CREATE INDEX idx_doc_template_versions_template ON public.document_template_versions(template_id);

-- Storage bucket for documents
INSERT INTO storage.buckets (id, name, public) VALUES ('documents', 'documents', false);

-- Storage RLS
CREATE POLICY "Authenticated users can upload documents" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'documents');
CREATE POLICY "Authenticated users can read documents" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'documents');

-- Realtime for approvals
ALTER PUBLICATION supabase_realtime ADD TABLE public.generated_documents;
