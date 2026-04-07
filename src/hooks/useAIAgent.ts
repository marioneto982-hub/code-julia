import { useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, isSupabaseRealtimeEnabled } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  humanizeJuliaBusinessFailure,
  humanizeJuliaDispatchError,
  isJuliaDispatchDeliveryIncomplete,
  isJuliaEnvelopeFailure,
  parseAiAgentResponseBody,
} from '@/lib/julia/aiAgentContract';
import { toast } from 'sonner';

// ── Agent Config ─────────────────────────────────────────────────
export function useAIAgentConfig() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['ai-agent-config', tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data, error } = await supabase
        .from('ai_agent_config' as any)
        .select('*')
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!tenantId,
  });
}

export function useSaveAIAgentConfig() {
  const qc = useQueryClient();
  const { tenantId } = useAuth();
  return useMutation({
    mutationFn: async (config: any) => {
      if (!tenantId) throw new Error('No tenant');
      const { data: existing } = await supabase
        .from('ai_agent_config' as any)
        .select('id')
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('ai_agent_config' as any)
          .update({ ...config, updated_at: new Date().toISOString() })
          .eq('id', (existing as any).id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('ai_agent_config' as any)
          .insert({ ...config, tenant_id: tenantId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-agent-config'] });
      toast.success('Configuração do agente salva');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ── AI Sessions ──────────────────────────────────────────────────
export function useAISessions(caseId?: string) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['ai-sessions', tenantId, caseId],
    queryFn: async () => {
      let q = supabase.from('ai_sessions' as any).select('*').eq('tenant_id', tenantId!);
      if (caseId) q = q.eq('case_id', caseId);
      q = q.order('created_at', { ascending: false }).limit(50);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });
}

// ── AI Agent Actions (audit log) ─────────────────────────────────
export function useAIAgentActions(filters?: { sessionId?: string; caseId?: string; limit?: number }) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['ai-agent-actions', tenantId, filters],
    queryFn: async () => {
      let q = supabase.from('ai_agent_actions' as any).select('*').eq('tenant_id', tenantId!);
      if (filters?.sessionId) q = q.eq('session_id', filters.sessionId);
      if (filters?.caseId) q = q.eq('case_id', filters.caseId);
      q = q.order('created_at', { ascending: false }).limit(filters?.limit || 100);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });
}

// ── Message Classifications ──────────────────────────────────────
export function useAIClassifications(sessionId?: string) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['ai-classifications', tenantId, sessionId],
    queryFn: async () => {
      let q = supabase.from('ai_message_classifications' as any).select('*').eq('tenant_id', tenantId!);
      if (sessionId) q = q.eq('session_id', sessionId);
      q = q.order('created_at', { ascending: false }).limit(100);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });
}

// ── Handoff Summaries ────────────────────────────────────────────
export function useHandoffSummaries(filters?: { status?: string; caseId?: string }) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['ai-handoff-summaries', tenantId, filters],
    queryFn: async () => {
      let q = supabase.from('ai_handoff_summaries' as any).select('*, collection_cases(id, stage, total_debt, priority, recovery_score, debtors(name, document_number))');
      q = q.eq('tenant_id', tenantId!);
      if (filters?.status) q = q.eq('human_status', filters.status);
      if (filters?.caseId) q = q.eq('case_id', filters.caseId);
      q = q.order('created_at', { ascending: false }).limit(100);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
    refetchInterval: isSupabaseRealtimeEnabled() ? false : 30_000,
  });
}

export function useUpdateHandoffStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, assignedTo }: { id: string; status: string; assignedTo?: string }) => {
      const update: any = { human_status: status };
      if (status === 'resolved') update.resolved_at = new Date().toISOString();
      if (assignedTo) update.assigned_to = assignedTo;
      const { error } = await supabase.from('ai_handoff_summaries' as any).update(update).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ai-handoff-summaries'] });
      toast.success('Status atualizado');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ── Offer History ────────────────────────────────────────────────
export function useAIOfferHistory(sessionId?: string) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['ai-offer-history', tenantId, sessionId],
    queryFn: async () => {
      let q = supabase.from('ai_offer_history' as any).select('*').eq('tenant_id', tenantId!);
      if (sessionId) q = q.eq('session_id', sessionId);
      q = q.order('offered_at', { ascending: false });
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });
}

// ── Send message to AI agent (calls edge function) ───────────────
export function useSendToAIAgent() {
  const qc = useQueryClient();
  const { tenantId } = useAuth();
  return useMutation({
    mutationFn: async ({ caseId, message, channel }: { caseId: string; message: string; channel?: string }) => {
      const { data, error } = await supabase.functions.invoke('ai-agent', {
        body: { case_id: caseId, message, channel: channel || 'whatsapp', tenant_id: tenantId },
      });
      if (error) throw error;
      const parsed = parseAiAgentResponseBody(data);
      if (isJuliaEnvelopeFailure(parsed) || isJuliaDispatchDeliveryIncomplete(parsed)) {
        throw new Error(humanizeJuliaBusinessFailure(parsed));
      }
      return data;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['ai-agent-actions'] });
      qc.invalidateQueries({ queryKey: ['ai-sessions'] });
      qc.invalidateQueries({ queryKey: ['case-interactions'] });
      if (data?.handoff) {
        qc.invalidateQueries({ queryKey: ['ai-handoff-summaries'] });
        toast.warning(`Caso escalado: ${data.trigger}`);
      }
    },
    onError: (e: any) => toast.error(humanizeJuliaDispatchError(e?.message)),
  });
}

// ── Realtime subscription for handoffs (cleanup em unmount) ─────
export function useHandoffRealtime() {
  const qc = useQueryClient();
  const { tenantId } = useAuth();

  useEffect(() => {
    if (!tenantId || !isSupabaseRealtimeEnabled()) return;
    const channel = supabase
      .channel(`ai-handoffs-${tenantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ai_handoff_summaries',
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ['ai-handoff-summaries'] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantId, qc]);
}
