import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface ApprovalRequest {
  id: string;
  approval_number: string;
  approval_type: string;
  risk_level: string;
  priority: string;
  status: string;
  case_id: string;
  debtor_id: string;
  portfolio_id: string | null;
  requested_by: string;
  requested_at: string;
  min_authority_level: string;
  assigned_approver_id: string | null;
  deadline_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision: string | null;
  decision_justification: string | null;
  adjustment_instructions: string | null;
  resubmitted_at: string | null;
  resubmission_notes: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  expired_at: string | null;
  executed_at: string | null;
  execution_reference_type: string | null;
  execution_reference_id: string | null;
  execution_snapshot: Record<string, unknown> | null;
  action_payload: Record<string, unknown>;
  policy_comparison: Record<string, unknown>;
  case_snapshot: Record<string, unknown>;
  tenant_id: string;
  created_at: string;
  updated_at: string;
}

export interface ApprovalEvent {
  id: string;
  approval_id: string;
  event_type: string;
  description: string;
  previous_status: string | null;
  new_status: string | null;
  performed_by: string | null;
  performer_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ApprovalPolicyConfig {
  id: string;
  approval_type: string;
  min_authority_level: string;
  deadline_hours: number;
  auto_assign_to: string | null;
  notify_profiles: string[];
  on_expiry: string;
  reminder_at_hours_remaining: number;
  require_dual_approval: boolean;
  tenant_id: string;
}

export const APPROVAL_TYPES = [
  { id: 'high_tone_message', name: 'Mensagem de tom elevado', risk: 'medium', authority: 'supervisor' },
  { id: 'out_of_policy_concession', name: 'Concessão fora da política', risk: 'high', authority: 'billing_manager' },
  { id: 'exceptional_agreement', name: 'Acordo excepcional', risk: 'high', authority: 'billing_manager' },
  { id: 'out_of_policy_discount', name: 'Desconto fora da regra', risk: 'high', authority: 'supervisor' },
  { id: 'sensitive_document', name: 'Documento sensível', risk: 'critical', authority: 'billing_manager' },
  { id: 'contestation_reclassification', name: 'Reclassificação de contestação', risk: 'critical', authority: 'billing_manager' },
  { id: 'collection_resume_after_payment_claim', name: 'Retomada após alegação de pagamento', risk: 'critical', authority: 'supervisor' },
  { id: 'closure_without_recovery', name: 'Encerramento sem recuperação', risk: 'critical', authority: 'billing_manager' },
  { id: 'custom_sensitive_action', name: 'Ação sensível personalizada', risk: 'medium', authority: 'supervisor' },
];

export const APPROVAL_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  pending: { label: 'Pendente', color: 'bg-amber-100 text-amber-800 border-amber-200' },
  approved: { label: 'Aprovado', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  refused: { label: 'Reprovado', color: 'bg-red-100 text-red-800 border-red-200' },
  adjustment_requested: { label: 'Ajuste solicitado', color: 'bg-purple-100 text-purple-800 border-purple-200' },
  resubmitted: { label: 'Resubmetido', color: 'bg-blue-100 text-blue-800 border-blue-200' },
  expired: { label: 'Expirado', color: 'bg-muted text-muted-foreground border-border' },
  cancelled: { label: 'Cancelado', color: 'bg-muted text-muted-foreground border-border' },
  executed: { label: 'Executado', color: 'bg-teal-100 text-teal-800 border-teal-200' },
};

export const RISK_CONFIG: Record<string, { label: string; color: string }> = {
  low: { label: 'Baixo', color: 'bg-muted text-muted-foreground' },
  medium: { label: 'Médio', color: 'bg-amber-100 text-amber-800' },
  high: { label: 'Alto', color: 'bg-orange-100 text-orange-800' },
  critical: { label: 'Crítico', color: 'bg-red-100 text-red-800' },
};

export const PRIORITY_CONFIG: Record<string, { label: string; color: string }> = {
  low: { label: 'Baixa', color: 'bg-muted text-muted-foreground' },
  medium: { label: 'Média', color: 'bg-blue-100 text-blue-800' },
  high: { label: 'Alta', color: 'bg-orange-100 text-orange-800' },
  urgent: { label: 'Urgente', color: 'bg-red-100 text-red-800 animate-pulse' },
};

export function useApprovalRequests(statusFilter?: string[]) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['approval-requests-v2', tenantId, statusFilter],
    queryFn: async () => {
      let q = supabase.from('approval_requests_v2' as any).select('*').order('created_at', { ascending: false });
      if (statusFilter && statusFilter.length > 0) {
        q = q.in('status', statusFilter);
      }
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as unknown as ApprovalRequest[];
    },
    enabled: !!tenantId,
  });
}

export function useApprovalDetail(approvalId: string | undefined) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['approval-detail-v2', approvalId],
    queryFn: async () => {
      const { data, error } = await supabase.from('approval_requests_v2' as any).select('*').eq('id', approvalId).single();
      if (error) throw error;
      return data as unknown as ApprovalRequest;
    },
    enabled: !!approvalId && !!tenantId,
  });
}

export function useApprovalEvents(approvalId: string | undefined) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['approval-events', approvalId],
    queryFn: async () => {
      const { data, error } = await supabase.from('approval_events' as any).select('*').eq('approval_id', approvalId).order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []) as unknown as ApprovalEvent[];
    },
    enabled: !!approvalId && !!tenantId,
  });
}

export function useApprovalPolicies() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['approval-policies', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase.from('approval_policy_config' as any).select('*');
      if (error) throw error;
      return (data || []) as unknown as ApprovalPolicyConfig[];
    },
    enabled: !!tenantId,
  });
}

export function useApprovalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { action: string; [key: string]: unknown }) => {
      const { data, error } = await supabase.functions.invoke('approval-engine', { body: payload });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['approval-requests-v2'] });
      queryClient.invalidateQueries({ queryKey: ['approval-detail-v2'] });
      queryClient.invalidateQueries({ queryKey: ['approval-events'] });
      queryClient.invalidateQueries({ queryKey: ['approval-policies'] });
    },
  });
}

export function getHoursRemaining(deadlineAt: string): number {
  const diff = new Date(deadlineAt).getTime() - Date.now();
  return Math.max(0, Math.round(diff / (1000 * 60 * 60)));
}

export function getApprovalTypeName(typeId: string): string {
  return APPROVAL_TYPES.find(t => t.id === typeId)?.name || typeId;
}
