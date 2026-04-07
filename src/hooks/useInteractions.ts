import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, isSupabaseRealtimeEnabled } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';

export interface CaseInteraction {
  id: string;
  tenant_id: string;
  case_id: string;
  channel: string;
  occurred_at: string;
  emitter_id: string | null;
  emitter_type: string;
  emitter_name: string | null;
  content: string | null;
  content_type: string;
  delivery_status: string;
  read_status: string;
  read_at: string | null;
  interaction_classification: string;
  operational_sentiment: string | null;
  markers: string[];
  suggested_next_action: string | null;
  negotiation_id: string | null;
  document_id: string | null;
  boleto_id: string | null;
  approval_id: string | null;
  created_by: string | null;
  metadata: Record<string, any> | null;
  created_at: string;
}

export interface ScheduledMessage {
  id: string;
  tenant_id: string;
  case_id: string;
  channel: string;
  content: string;
  scheduled_for: string;
  status: string;
  created_by: string | null;
  sent_at: string | null;
  created_at: string;
}

// ─── Queries ─────────────────────────────────────────────────

export function useCaseInteractions(caseId: string, filters?: { channel?: string; classification?: string; emitterType?: string }) {
  return useQuery({
    queryKey: ['case-interactions', caseId, filters],
    queryFn: async () => {
      let query = supabase
        .from('case_interactions')
        .select('*')
        .eq('case_id', caseId)
        .order('occurred_at', { ascending: false })
        .limit(200);

      if (filters?.channel) query = query.eq('channel', filters.channel as any);
      if (filters?.classification) query = query.eq('interaction_classification', filters.classification as any);
      if (filters?.emitterType) query = query.eq('emitter_type', filters.emitterType as any);

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as CaseInteraction[];
    },
    enabled: !!caseId,
  });
}

export function useInboxCases() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['inbox-cases', tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      // Get cases with their latest interaction
      const { data: cases, error } = await supabase
        .from('collection_cases')
        .select('*, debtors(name, document_number, phone_primary), client_portfolios(name)')
        .eq('tenant_id', tenantId)
        .is('deleted_at', null)
        .not('stage', 'in', '(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)')
        .order('updated_at', { ascending: false })
        .limit(100);

      if (error) throw error;
      if (!cases || cases.length === 0) return [];

      // Get latest interaction for each case
      const caseIds = cases.map((c) => c.id);
      const { data: interactions } = await supabase
        .from('case_interactions')
        .select('case_id, channel, content, occurred_at, markers, read_status, emitter_type')
        .in('case_id', caseIds)
        .order('occurred_at', { ascending: false });

      // Map latest interaction to each case
      const latestByCase: Record<string, (typeof interactions)[number]> = {};
      (interactions || []).forEach((i) => {
        if (!latestByCase[i.case_id]) latestByCase[i.case_id] = i;
      });

      return cases.map((c) => ({
        ...c,
        latestInteraction: latestByCase[c.id] || null,
      }));
    },
  });
}

export function useScheduledMessages(caseId: string) {
  return useQuery({
    queryKey: ['scheduled-messages', caseId],
    queryFn: async () => {
      const { data, error } = await supabase.from('scheduled_messages')
        .select('*')
        .eq('case_id', caseId)
        .order('scheduled_for', { ascending: true });
      if (error) throw error;
      return (data || []) as ScheduledMessage[];
    },
    enabled: !!caseId,
  });
}

// ─── Mutations ───────────────────────────────────────────────

export function useCreateInteraction(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: Partial<CaseInteraction> & { tenant_id: string; channel: string }) => {
      const { error } = await (supabase as any).from('case_interactions').insert({
        ...input,
        case_id: caseId,
        occurred_at: input.occurred_at || new Date().toISOString(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['case-interactions', caseId] });
      qc.invalidateQueries({ queryKey: ['inbox-cases'] });
    },
  });
}

export function useCreateScheduledMessage(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tenant_id: string; channel: string; content: string; scheduled_for: string; created_by?: string }) => {
      const { error } = await (supabase as any).from('scheduled_messages').insert({ ...input, case_id: caseId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['scheduled-messages', caseId] }),
  });
}

// ─── Realtime ────────────────────────────────────────────────

export function useInteractionRealtime(caseId: string) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!caseId) return;

    const channel = supabase
      .channel(`interactions-${caseId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'case_interactions', filter: `case_id=eq.${caseId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['case-interactions', caseId] });
        }
      )
      .subscribe();

    const pollMs = isSupabaseRealtimeEnabled() ? 0 : 25_000;
    const pollId =
      pollMs > 0
        ? window.setInterval(() => {
            qc.invalidateQueries({ queryKey: ['case-interactions', caseId] });
          }, pollMs)
        : 0;

    return () => {
      supabase.removeChannel(channel);
      if (pollId) window.clearInterval(pollId);
    };
  }, [caseId, qc]);
}
