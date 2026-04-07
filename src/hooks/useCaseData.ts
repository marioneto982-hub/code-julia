import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import type { CaseStage } from '@/types/database-tables';

// Helper for tables not yet in auto-generated types
function q(table: string) {
  return (supabase as any).from(table);
}

// ─── Types ───────────────────────────────────────────────────

export interface CaseRecord {
  id: string;
  tenant_id: string;
  debtor_id: string;
  portfolio_id: string | null;
  assigned_to: string | null;
  assigned_type: string | null;
  stage: string | null;
  priority: string | null;
  total_debt: number | null;
  debts_count: number | null;
  contact_score: number | null;
  recovery_score: number | null;
  contact_status: string | null;
  negotiation_status: string | null;
  tags: string[] | null;
  next_action: string | null;
  next_action_date: string | null;
  last_contact_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  deleted_at: string | null;
  // Joined
  debtors?: any;
  client_portfolios?: { name?: string } | null;
}

export interface CaseContact {
  id: string; case_id: string; channel: string; result: string;
  contacted_at: string; duration_seconds: number | null; summary: string | null;
  next_followup_at: string | null; created_by: string | null; created_at: string;
}

export interface CaseNegotiation {
  id: string; case_id: string; proposed_value: number; installments: number;
  discount_percent: number; valid_until: string | null; status: string;
  notes: string | null; created_by: string | null; created_at: string;
}

export interface CasePromise {
  id: string; case_id: string; promised_value: number; promised_date: string;
  status: string; created_by: string | null; created_at: string; updated_at: string;
}

export interface CaseAgreement {
  id: string; case_id: string; total_value: number; installments: number;
  installment_value: number; signed_at: string | null; status: string;
  created_by: string | null; created_at: string;
}

export interface CaseInstallment {
  id: string; agreement_id: string; number: number; value: number;
  due_date: string; paid_at: string | null; status: string; created_at: string;
}

export interface CaseBoleto {
  id: string; boleto_number: string; case_id: string; debtor_id: string;
  context_type: string; agreement_id: string | null; installment_id: string | null;
  promise_id: string | null; proposal_id: string | null; debt_id: string | null;
  status: string; value: number; original_value: number;
  interest_value: number; fine_value: number; discount_value: number;
  due_date: string; issue_date: string | null;
  paid_at: string | null; paid_value: number | null; paid_channel: string | null;
  barcode: string | null; digitable_line: string | null; pix_key: string | null;
  sent_at: string | null; sent_via: string | null;
  overdue_since: string | null; overdue_days: number | null;
  cancelled_at: string | null; cancellation_reason: string | null;
  replaced_by: string | null; replaces: string | null;
  collection_reentry_triggered: boolean; integration_status: string;
  tenant_id: string; created_at: string; updated_at: string;
}

export interface CaseDocument {
  id: string; case_id: string; name: string; type: string;
  file_path: string | null; description: string | null;
  uploaded_by: string | null; created_at: string;
}

export interface CaseTask {
  id: string; case_id: string; title: string; description: string | null;
  assigned_to: string | null; due_at: string | null; status: string;
  created_by: string | null; created_at: string; completed_at: string | null;
}

export interface CaseNote {
  id: string; case_id: string; content: string;
  created_by: string | null; created_at: string;
}

export interface CaseApproval {
  id: string; case_id: string; type: string; requested_by: string | null;
  reviewed_by: string | null; status: string; justification: string | null;
  created_at: string; reviewed_at: string | null;
}

export interface CaseStageHistory {
  id: string; case_id: string; from_stage: string | null; to_stage: string;
  changed_by: string | null; notes: string | null; created_at: string;
}

export interface CaseAlert {
  id: string; case_id: string; type: string; message: string;
  is_resolved: boolean; resolved_at: string | null; created_at: string;
}

// ─── Types ─────────────────────────────────────────────────── (agrupados)

export interface CasoAgrupado {
  debtor_id: string;
  debtor_name: string;
  cpf: string;
  phone_primary: string | null;
  portfolio_name: string | null;
  total_casos: number;
  valor_total: number;
  valor_atualizado: number;
  media_atraso: number;
  estagio: string;
  recovery_score: number;
  last_case_id: string;
  last_updated_at: string;
}

// ─── Queries ─────────────────────────────────────────────────

export function useCasosAgrupados(filters?: { stage?: string; portfolioId?: string; search?: string }) {
  const { tenantId } = useAuth();

  // Realtime: invalida lista de casos quando collection_cases ou debts mudam
  useRealtimeSync({
    channelName: `cases-list-${tenantId}`,
    tables: ["collection_cases", "debts"],
    queryKeys: [
      ["casos-agrupados", tenantId!],
      ["cases", tenantId!],
    ],
    enabled: !!tenantId,
  });

  return useQuery({
    queryKey: ['casos-agrupados', tenantId, filters],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('get_casos_agrupados', {
        p_tenant_id: tenantId,
        p_stage: filters?.stage || null,
        p_portfolio_id: filters?.portfolioId || null,
        p_search: filters?.search || null,
      });
      if (error) throw error;
      return (data || []) as unknown as CasoAgrupado[];
    },
    staleTime: 2 * 60_000,
  });
}

export function useCasesList(filters?: { stage?: string; portfolioId?: string; priority?: string }) {
  const { tenantId } = useAuth();

  useRealtimeSync({
    channelName: `cases-kanban-${tenantId}`,
    tables: ["collection_cases", "debts"],
    queryKeys: [
      ["cases", tenantId!],
      ["casos-agrupados", tenantId!],
    ],
    enabled: !!tenantId,
  });

  return useQuery({
    queryKey: ['cases', tenantId, filters],
    enabled: !!tenantId,
    queryFn: async () => {
      let query = supabase
        .from('collection_cases')
        .select('*, debtors(name, document_number, document_type, email, phone_primary), client_portfolios(name)')
        .eq('tenant_id', tenantId!)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(500);

      if (filters?.stage) query = query.eq('stage', filters.stage as CaseStage);
      if (filters?.portfolioId) query = query.eq('portfolio_id', filters.portfolioId);
      if (filters?.priority) query = query.eq('priority', filters.priority);

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as CaseRecord[];
    },
  });
}

export function useCaseDetail(caseId: string) {
  return useQuery({
    queryKey: ['case', caseId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('collection_cases')
        .select('*, debtors(*), client_portfolios(name)')
        .eq('id', caseId)
        .is('deleted_at', null)
        .single();
      if (error) throw error;
      return data as CaseRecord;
    },
    enabled: !!caseId,
  });
}

export function useCaseDebts(debtorId: string | undefined) {
  return useQuery({
    queryKey: ['case-debts', debtorId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('debts')
        .select('*')
        .eq('debtor_id', debtorId!)
        .is('deleted_at', null)
        .order('due_date', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!debtorId,
  });
}

export function useCaseContacts(caseId: string) {
  return useQuery({
    queryKey: ['case-contacts', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_contacts')
        .select('*').eq('case_id', caseId).order('contacted_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseContact[];
    },
    enabled: !!caseId,
  });
}

export function useCaseNegotiations(caseId: string) {
  return useQuery({
    queryKey: ['case-negotiations', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_negotiations')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseNegotiation[];
    },
    enabled: !!caseId,
  });
}

export function useCasePromises(caseId: string) {
  return useQuery({
    queryKey: ['case-promises', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_promises')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CasePromise[];
    },
    enabled: !!caseId,
  });
}

export function useCaseAgreements(caseId: string) {
  return useQuery({
    queryKey: ['case-agreements', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_agreements')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseAgreement[];
    },
    enabled: !!caseId,
  });
}

export function useCaseInstallments(agreementId: string | undefined) {
  return useQuery({
    queryKey: ['case-installments', agreementId],
    queryFn: async () => {
      const { data, error } = await q('case_installments')
        .select('*').eq('agreement_id', agreementId!).order('number', { ascending: true });
      if (error) throw error;
      return (data || []) as CaseInstallment[];
    },
    enabled: !!agreementId,
  });
}

export function useCaseBoletos(caseId: string) {
  return useQuery({
    queryKey: ['case-boletos', caseId],
    queryFn: async () => {
      const { data, error } = await q('boletos')
        .select('*').eq('case_id', caseId).order('due_date', { ascending: true });
      if (error) throw error;
      return (data || []) as CaseBoleto[];
    },
    enabled: !!caseId,
  });
}

export function useCaseDocuments(caseId: string) {
  return useQuery({
    queryKey: ['case-documents', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_documents')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseDocument[];
    },
    enabled: !!caseId,
  });
}

export function useCaseTasks(caseId: string) {
  return useQuery({
    queryKey: ['case-tasks', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_tasks')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseTask[];
    },
    enabled: !!caseId,
  });
}

export function useCaseNotes(caseId: string) {
  return useQuery({
    queryKey: ['case-notes', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_notes')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseNote[];
    },
    enabled: !!caseId,
  });
}

export function useCaseApprovals(caseId: string) {
  return useQuery({
    queryKey: ['case-approvals', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_approvals')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseApproval[];
    },
    enabled: !!caseId,
  });
}

export function useCaseStageHistory(caseId: string) {
  return useQuery({
    queryKey: ['case-stage-history', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_stage_history')
        .select('*').eq('case_id', caseId).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseStageHistory[];
    },
    enabled: !!caseId,
  });
}

export function useCaseAlerts(caseId: string) {
  return useQuery({
    queryKey: ['case-alerts', caseId],
    queryFn: async () => {
      const { data, error } = await q('case_alerts')
        .select('*').eq('case_id', caseId).eq('is_resolved', false).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CaseAlert[];
    },
    enabled: !!caseId,
  });
}

// ─── Mutations ───────────────────────────────────────────────

export function useCreateCaseContact(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tenant_id: string; channel: string; result: string; contacted_at: string; duration_seconds?: number; summary?: string; next_followup_at?: string; created_by?: string }) => {
      const { error } = await q('case_contacts').insert({ ...input, case_id: caseId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case-contacts', caseId] }),
  });
}

export function useCreateCaseNote(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tenant_id: string; content: string; created_by?: string }) => {
      const { error } = await q('case_notes').insert({ ...input, case_id: caseId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case-notes', caseId] }),
  });
}

export function useCreateCaseTask(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tenant_id: string; title: string; description?: string; assigned_to?: string; due_at?: string; created_by?: string }) => {
      const { error } = await q('case_tasks').insert({ ...input, case_id: caseId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case-tasks', caseId] }),
  });
}

export function useCompleteCaseTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskId, caseId }: { taskId: string; caseId: string }) => {
      const { error } = await q('case_tasks').update({ status: 'done', completed_at: new Date().toISOString() }).eq('id', taskId);
      if (error) throw error;
      return caseId;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['case-tasks', vars.caseId] }),
  });
}

export function useCreateCaseNegotiation(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tenant_id: string; proposed_value: number; installments: number; discount_percent: number; valid_until?: string; notes?: string; created_by?: string }) => {
      const { error } = await q('case_negotiations').insert({ ...input, case_id: caseId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case-negotiations', caseId] }),
  });
}

export function useCreateCasePromise(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tenant_id: string; promised_value: number; promised_date: string; created_by?: string }) => {
      const { error } = await q('case_promises').insert({ ...input, case_id: caseId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case-promises', caseId] }),
  });
}

export function useChangeCaseStage(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { newStage: string; notes?: string; changedBy?: string; tenantId: string; oldStage?: string }) => {
      // Update case stage
      const { error: updateError } = await supabase
        .from('collection_cases')
        .update({ stage: input.newStage as CaseStage, updated_at: new Date().toISOString() })
        .eq('id', caseId);
      if (updateError) throw updateError;
      // Record history
      const { error: histError } = await q('case_stage_history').insert({
        case_id: caseId,
        tenant_id: input.tenantId,
        from_stage: input.oldStage || null,
        to_stage: input.newStage,
        changed_by: input.changedBy || null,
        notes: input.notes || null,
      });
      if (histError) throw histError;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['case', caseId] });
      qc.invalidateQueries({ queryKey: ['case-stage-history', caseId] });
      qc.invalidateQueries({ queryKey: ['cases'] });
      qc.invalidateQueries({ queryKey: ['casos-agrupados'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['executive-portfolio-cards'] });
      qc.invalidateQueries({ queryKey: ['portfolio-cases'] });
      qc.invalidateQueries({ queryKey: ['portfolio-metrics'] });
      qc.invalidateQueries({ queryKey: ['portfolio-detail'] });
      qc.invalidateQueries({ queryKey: ['client_portfolios'] });
    },
  });
}
