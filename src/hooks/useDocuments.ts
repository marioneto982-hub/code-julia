import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

function q(table: string) { return (supabase as any).from(table); }

// ─── Types ───────────────────────────────────────────────
export interface DocTemplate {
  id: string; tenant_id: string; name: string; document_type: string;
  description: string | null; status: string; is_default: boolean;
  requires_approval: boolean; requires_signature: boolean;
  current_version_id: string | null; created_by: string | null;
  created_at: string; updated_at: string;
}

export interface DocTemplateVersion {
  id: string; template_id: string; version_number: number;
  content_html: string; header_html: string | null; footer_html: string | null;
  variables_used: string[]; change_summary: string | null;
  created_by: string | null; created_at: string;
}

export interface GeneratedDocument {
  id: string; document_number: string; template_id: string | null;
  template_version_id: string | null; document_type: string;
  case_id: string; debtor_id: string; debt_id: string | null;
  agreement_id: string | null; proposal_id: string | null;
  status: string; content_html: string; variables_snapshot: Record<string, any>;
  generated_by: string | null; generated_at: string;
  approved_by: string | null; approved_at: string | null;
  approval_notes: string | null; refused_by: string | null;
  refused_at: string | null; refusal_reason: string | null;
  sent_at: string | null; sent_via: string | null; sent_by: string | null;
  signed_at: string | null; signed_confirmation: string | null;
  closed_at: string | null; file_path: string | null;
  created_at: string; updated_at: string;
}

export interface DocumentEvent {
  id: string; document_id: string; event_type: string;
  description: string | null; performed_by: string | null;
  performer_type: string; metadata: Record<string, any> | null;
  created_at: string;
}

// ─── Templates ───────────────────────────────────────────
export function useDocTemplates() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['doc-templates', tenantId],
    queryFn: async () => {
      const { data, error } = await q('document_templates_v2').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as DocTemplate[];
    },
    enabled: !!tenantId,
  });
}

export function useDocTemplateVersions(templateId?: string) {
  return useQuery({
    queryKey: ['doc-template-versions', templateId],
    queryFn: async () => {
      const { data, error } = await q('document_template_versions').select('*')
        .eq('template_id', templateId).order('version_number', { ascending: false });
      if (error) throw error;
      return data as DocTemplateVersion[];
    },
    enabled: !!templateId,
  });
}

export function useDocTemplateCurrentVersion(templateId?: string) {
  return useQuery({
    queryKey: ['doc-template-current-version', templateId],
    queryFn: async () => {
      const { data: tmpl } = await q('document_templates_v2').select('current_version_id').eq('id', templateId).single();
      if (!tmpl?.current_version_id) return null;
      const { data, error } = await q('document_template_versions').select('*').eq('id', tmpl.current_version_id).single();
      if (error) throw error;
      return data as DocTemplateVersion;
    },
    enabled: !!templateId,
  });
}

// ─── Generated Documents ─────────────────────────────────
export function useGeneratedDocuments(caseId?: string) {
  return useQuery({
    queryKey: ['generated-documents', caseId],
    queryFn: async () => {
      let query = q('generated_documents').select('*').order('created_at', { ascending: false });
      if (caseId) query = query.eq('case_id', caseId);
      const { data, error } = await query.limit(200);
      if (error) throw error;
      return data as GeneratedDocument[];
    },
    enabled: caseId !== undefined,
  });
}

export function useAllGeneratedDocuments() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['all-generated-documents', tenantId],
    queryFn: async () => {
      const { data, error } = await q('generated_documents').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      return data as GeneratedDocument[];
    },
    enabled: !!tenantId,
  });
}

export function usePendingApprovalDocs() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['pending-approval-docs', tenantId],
    queryFn: async () => {
      const { data, error } = await q('generated_documents').select('*')
        .eq('status', 'pending_approval').order('created_at');
      if (error) throw error;
      return data as GeneratedDocument[];
    },
    enabled: !!tenantId,
  });
}

// ─── Document Events ─────────────────────────────────────
export function useDocumentEvents(documentId?: string) {
  return useQuery({
    queryKey: ['document-events', documentId],
    queryFn: async () => {
      const { data, error } = await q('document_events').select('*')
        .eq('document_id', documentId).order('created_at', { ascending: false });
      if (error) throw error;
      return data as DocumentEvent[];
    },
    enabled: !!documentId,
  });
}

// ─── Mutations via Edge Function ─────────────────────────
function useDocAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: Record<string, any>) => {
      const { data, error } = await supabase.functions.invoke('document-engine', { body: payload });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doc-templates'] });
      qc.invalidateQueries({ queryKey: ['doc-template-versions'] });
      qc.invalidateQueries({ queryKey: ['generated-documents'] });
      qc.invalidateQueries({ queryKey: ['all-generated-documents'] });
      qc.invalidateQueries({ queryKey: ['pending-approval-docs'] });
      qc.invalidateQueries({ queryKey: ['document-events'] });
    },
  });
}

export function useCreateTemplate() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { name: string; document_type: string; description?: string; requires_approval?: boolean; requires_signature?: boolean; content_html?: string; header_html?: string; footer_html?: string }) =>
      action.mutateAsync({ action: 'create_template', ...params }),
    onSuccess: () => toast.success('Template criado com sucesso'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useUpdateTemplateVersion() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { template_id: string; content_html: string; header_html?: string; footer_html?: string; change_summary?: string }) =>
      action.mutateAsync({ action: 'update_template_version', ...params }),
    onSuccess: () => toast.success('Nova versão publicada'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useGenerateDocument() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { template_id: string; case_id: string; debt_id?: string; agreement_id?: string; proposal_id?: string; manual_variables?: Record<string, string> }) =>
      action.mutateAsync({ action: 'generate_document', ...params }),
    onSuccess: () => toast.success('Documento gerado com sucesso'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useApproveDocument() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { document_id: string; notes?: string }) =>
      action.mutateAsync({ action: 'approve_document', ...params }),
    onSuccess: () => toast.success('Documento aprovado'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useRefuseDocument() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { document_id: string; reason: string }) =>
      action.mutateAsync({ action: 'refuse_document', ...params }),
    onSuccess: () => toast.success('Documento recusado'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useSendDocument() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { document_id: string; channel: string }) =>
      action.mutateAsync({ action: 'send_document', ...params }),
    onSuccess: () => toast.success('Documento enviado'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useRegisterSignature() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { document_id: string; confirmation?: string }) =>
      action.mutateAsync({ action: 'register_signature', ...params }),
    onSuccess: () => toast.success('Assinatura registrada'),
    onError: (e: any) => toast.error(e.message),
  });
}

export function useSubmitForApproval() {
  const action = useDocAction();
  return useMutation({
    mutationFn: (params: { document_id: string }) =>
      action.mutateAsync({ action: 'submit_for_approval', ...params }),
    onSuccess: () => toast.success('Enviado para aprovação'),
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Direct template update (status, name, etc) ─────────
export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { id: string; updates: Partial<DocTemplate> }) => {
      const { error } = await q('document_templates_v2').update(params.updates).eq('id', params.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doc-templates'] });
      toast.success('Template atualizado');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Constants ───────────────────────────────────────────
export const DOC_TYPE_LABELS: Record<string, string> = {
  debt_confession: 'Confissão de Dívida',
  agreement_term: 'Termo de Acordo',
  negotiation_proposal: 'Proposta de Negociação',
  discharge_receipt: 'Comprovante de Quitação',
  installment_summary: 'Resumo do Parcelamento',
};

export const DOC_TYPE_COLORS: Record<string, string> = {
  debt_confession: 'bg-red-100 text-red-800',
  agreement_term: 'bg-green-100 text-green-800',
  negotiation_proposal: 'bg-blue-100 text-blue-800',
  discharge_receipt: 'bg-teal-100 text-teal-800',
  installment_summary: 'bg-amber-100 text-amber-800',
};

export const DOC_STATUS_LABELS: Record<string, string> = {
  draft: 'Rascunho',
  pending_approval: 'Pendente de aprovação',
  approved: 'Aprovado',
  sent: 'Enviado',
  signed: 'Assinado',
  closed: 'Encerrado',
  refused: 'Recusado',
  superseded: 'Substituído',
};

export const DOC_STATUS_COLORS: Record<string, string> = {
  draft: 'bg-muted text-muted-foreground',
  pending_approval: 'bg-amber-100 text-amber-800',
  approved: 'bg-blue-100 text-blue-800',
  sent: 'bg-teal-100 text-teal-800',
  signed: 'bg-green-100 text-green-800',
  closed: 'bg-muted text-muted-foreground',
  refused: 'bg-red-100 text-red-800',
  superseded: 'bg-muted text-muted-foreground',
};

export const DYNAMIC_VARIABLE_GROUPS = [
  {
    name: 'Devedor',
    variables: [
      { key: 'devedor.nome', label: 'Nome completo' },
      { key: 'devedor.cpf_cnpj', label: 'CPF/CNPJ' },
      { key: 'devedor.endereco', label: 'Endereço completo' },
      { key: 'devedor.cidade', label: 'Cidade' },
      { key: 'devedor.estado', label: 'Estado' },
      { key: 'devedor.cep', label: 'CEP' },
      { key: 'devedor.email', label: 'E-mail' },
      { key: 'devedor.telefone', label: 'Telefone' },
    ],
  },
  {
    name: 'Dívida',
    variables: [
      { key: 'divida.valor_original', label: 'Valor original' },
      { key: 'divida.saldo_atual', label: 'Saldo atual' },
      { key: 'divida.vencimento', label: 'Vencimento' },
      { key: 'divida.dias_atraso', label: 'Dias de atraso' },
      { key: 'divida.numero_contrato', label: 'Nº contrato' },
      { key: 'divida.origem', label: 'Origem' },
    ],
  },
  {
    name: 'Acordo',
    variables: [
      { key: 'acordo.valor_total', label: 'Valor total' },
      { key: 'acordo.desconto_percentual', label: 'Desconto %' },
      { key: 'acordo.numero_parcelas', label: 'Nº parcelas' },
      { key: 'acordo.valor_parcela', label: 'Valor parcela' },
      { key: 'acordo.data_formalizacao', label: 'Data formalização' },
      { key: 'acordo.tabela_parcelas', label: 'Tabela de parcelas' },
    ],
  },
  {
    name: 'Sistema',
    variables: [
      { key: 'sistema.data_geracao', label: 'Data de geração' },
      { key: 'sistema.hora_geracao', label: 'Hora de geração' },
      { key: 'sistema.id_documento', label: 'ID do documento' },
    ],
  },
];
