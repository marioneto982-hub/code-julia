import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

function q(table: string) { return (supabase as any).from(table); }

// ─── Types ─────────────────────────────────
export interface NegotiationTrail {
  id: string; tenant_id: string; case_id: string; status: string;
  opened_by: string | null; assigned_to: string | null; opened_at: string;
  last_activity_at: string; closed_at: string | null; closure_reason: string | null;
  risk_alerts: any; created_at: string; updated_at: string;
}

export interface Proposal {
  id: string; tenant_id: string; trail_id: string; case_id: string;
  proposal_number: number; modality: string; original_value: number;
  proposed_value: number; discount_percent: number;
  entry_value: number | null; entry_due_date: string | null;
  installments: number | null; installment_value: number | null;
  first_installment_date: string | null; installment_interval_days: number | null;
  valid_until: string; is_exceptional: boolean;
  exceptional_justification: string | null;
  approval_status: string; approved_by: string | null; approved_at: string | null;
  approval_notes: string | null; status: string;
  debtor_response: string | null; responded_at: string | null;
  sent_via: string | null; sent_at: string | null;
  created_by: string | null; created_at: string;
}

export interface CounterProposal {
  id: string; trail_id: string; proposal_id: string; modality: string;
  requested_value: number; requested_discount_percent: number;
  requested_installments: number | null; requested_entry_value: number | null;
  requested_first_date: string | null; debtor_justification: string | null;
  within_policy: boolean; status: string; analysis_notes: string | null;
  analyzed_by: string | null; analyzed_at: string | null;
  registered_by: string | null; created_at: string;
}

export interface Objection {
  id: string; trail_id: string; objection_type: string; description: string;
  response_given: string | null; resolved: boolean; resolved_at: string | null;
  registered_by: string | null; created_at: string;
}

export interface PaymentPromise {
  id: string; trail_id: string; case_id: string; proposal_id: string | null;
  promised_value: number; promised_date: string;
  payment_channel: string; boleto_id: string | null;
  confirmation_channel: string; confirmation_transcript: string | null;
  status: string; fulfilled_value: number | null; fulfilled_at: string | null;
  broken_at: string | null; broken_reason: string | null;
  alert_sent_48h: boolean; alert_sent_24h: boolean; alert_sent_on_day: boolean;
  registered_by: string | null; created_at: string; updated_at: string;
}

export interface NegAgreement {
  id: string; trail_id: string; case_id: string; proposal_id: string;
  agreement_number: string; modality: string;
  original_debt_value: number; agreed_total_value: number; discount_applied: number;
  entry_value: number | null; entry_due_date: string | null; entry_paid_at: string | null;
  total_installments: number; installment_value: number;
  status: string; broken_at: string | null; broken_reason: string | null;
  completed_at: string | null; document_id: string | null;
  formalized_by: string | null; formalized_at: string;
  created_at: string; updated_at: string;
}

export interface NegInstallment {
  id: string; agreement_id: string; case_id: string;
  installment_number: number; value: number; due_date: string;
  status: string; boleto_id: string | null;
  paid_value: number | null; paid_at: string | null; payment_channel: string | null;
  overdue_since: string | null; overdue_days: number;
  alert_sent_3d: boolean; alert_sent_1d: boolean;
  alert_sent_on_due: boolean; alert_sent_overdue: boolean;
  created_at: string; updated_at: string;
}

export interface NegotiationEvent {
  id: string; trail_id: string; event_type: string; description: string;
  reference_id: string | null; reference_type: string | null;
  previous_status: string | null; new_status: string | null;
  performed_by: string | null; performer_type: string;
  metadata: any; created_at: string;
}

// ─── Queries ─────────────────────────────────

export function useNegotiationTrail(caseId: string) {
  return useQuery({
    queryKey: ['neg-trail', caseId],
    queryFn: async () => {
      const { data, error } = await q('negotiation_trails').select('*').eq('case_id', caseId).maybeSingle();
      if (error) throw error;
      return data as NegotiationTrail | null;
    },
    enabled: !!caseId,
  });
}

export function useNegotiationTrails(filters?: { status?: string }) {
  return useQuery({
    queryKey: ['neg-trails', filters],
    queryFn: async () => {
      let query = q('negotiation_trails').select('*, collection_cases(id, total_debt, stage, debtor_id, debtors(name, document_number))').order('last_activity_at', { ascending: false }).limit(500);
      if (filters?.status) query = query.eq('status', filters.status);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as (NegotiationTrail & { collection_cases: any })[];
    },
  });
}

export function useProposals(trailId: string | undefined) {
  return useQuery({
    queryKey: ['neg-proposals', trailId],
    queryFn: async () => {
      const { data, error } = await q('proposals').select('*').eq('trail_id', trailId!).order('proposal_number', { ascending: true });
      if (error) throw error;
      return (data || []) as Proposal[];
    },
    enabled: !!trailId,
  });
}

export function useCounterProposals(trailId: string | undefined) {
  return useQuery({
    queryKey: ['neg-counter-proposals', trailId],
    queryFn: async () => {
      const { data, error } = await q('counter_proposals').select('*').eq('trail_id', trailId!).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as CounterProposal[];
    },
    enabled: !!trailId,
  });
}

export function useObjections(trailId: string | undefined) {
  return useQuery({
    queryKey: ['neg-objections', trailId],
    queryFn: async () => {
      const { data, error } = await q('objections').select('*').eq('trail_id', trailId!).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as Objection[];
    },
    enabled: !!trailId,
  });
}

export function usePaymentPromises(trailId: string | undefined) {
  return useQuery({
    queryKey: ['neg-promises', trailId],
    queryFn: async () => {
      const { data, error } = await q('payment_promises').select('*').eq('trail_id', trailId!).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as PaymentPromise[];
    },
    enabled: !!trailId,
  });
}

export function useNegAgreements(trailId: string | undefined) {
  return useQuery({
    queryKey: ['neg-agreements', trailId],
    queryFn: async () => {
      const { data, error } = await q('negotiation_agreements').select('*').eq('trail_id', trailId!).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as NegAgreement[];
    },
    enabled: !!trailId,
  });
}

export function useNegInstallments(agreementId: string | undefined) {
  return useQuery({
    queryKey: ['neg-installments', agreementId],
    queryFn: async () => {
      const { data, error } = await q('neg_installments').select('*').eq('agreement_id', agreementId!).order('installment_number', { ascending: true });
      if (error) throw error;
      return (data || []) as NegInstallment[];
    },
    enabled: !!agreementId,
  });
}

export function useNegEvents(trailId: string | undefined) {
  return useQuery({
    queryKey: ['neg-events', trailId],
    queryFn: async () => {
      const { data, error } = await q('negotiation_events').select('*').eq('trail_id', trailId!).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as NegotiationEvent[];
    },
    enabled: !!trailId,
  });
}

export function useAllAgreements(filters?: { status?: string }) {
  return useQuery({
    queryKey: ['all-neg-agreements', filters],
    queryFn: async () => {
      let query = q('negotiation_agreements').select('*, collection_cases(id, debtor_id, debtors(name, document_number), total_debt, stage)').order('created_at', { ascending: false }).limit(500);
      if (filters?.status) query = query.eq('status', filters.status);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as (NegAgreement & { collection_cases: any })[];
    },
  });
}

export function usePendingApprovalProposals() {
  return useQuery({
    queryKey: ['pending-approval-proposals'],
    queryFn: async () => {
      const { data, error } = await q('proposals').select('*, collection_cases:case_id(id, debtors:debtor_id(name, document_number))').eq('approval_status', 'pending').order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as (Proposal & { collection_cases: any })[];
    },
  });
}

// ─── Mutations (via Edge Function) ─────────

function useNegAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, any>) => {
      const { data, error } = await supabase.functions.invoke('negotiation-engine', { body });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['neg-trail'] });
      qc.invalidateQueries({ queryKey: ['neg-trails'] });
      qc.invalidateQueries({ queryKey: ['neg-proposals'] });
      qc.invalidateQueries({ queryKey: ['neg-promises'] });
      qc.invalidateQueries({ queryKey: ['neg-agreements'] });
      qc.invalidateQueries({ queryKey: ['neg-installments'] });
      qc.invalidateQueries({ queryKey: ['neg-events'] });
      qc.invalidateQueries({ queryKey: ['neg-objections'] });
      qc.invalidateQueries({ queryKey: ['all-neg-agreements'] });
      qc.invalidateQueries({ queryKey: ['pending-approval-proposals'] });
    },
  });
}

export function useGetOrCreateTrail() { return useNegAction(); }
export function useCreateProposal() { return useNegAction(); }
export function useRegisterPromise() { return useNegAction(); }
export function useFormalizeAgreement() { return useNegAction(); }
export function useRegisterInstallmentPayment() { return useNegAction(); }
export function useRegisterBreak() { return useNegAction(); }
export function useApproveProposal() { return useNegAction(); }
export function useRegisterObjection() { return useNegAction(); }
export function useFulfillPromise() { return useNegAction(); }
