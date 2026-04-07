import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';

export interface ConversationError {
  id: string;
  tenant_id: string;
  caso_id: string | null;
  devedor_id: string | null;
  devedor_nome: string | null;
  session_id: string | null;
  tipo_erro: string;
  mensagem_original: string | null;
  mensagem_corrigida: string | null;
  fase_atual: number | null;
  autocorrigido: boolean;
  requer_humano: boolean;
  visualizado: boolean;
  created_at: string;
}

const ERROR_LABELS: Record<string, string> = {
  ERRO_DUPLA_PERGUNTA: 'Duas perguntas',
  ERRO_PALAVRA_PROIBIDA: 'Palavra proibida',
  ERRO_ESCALADA_INDEVIDA: 'Escalada indevida',
  ERRO_REPETICAO_FASE: 'Repetição de fase',
  ERRO_MENSAGEM_LONGA: 'Mensagem longa',
  ERRO_FROMME: 'Loop fromMe',
  ERRO_FALLBACK: 'Fallback enviado',
  ERRO_TRANSCRICAO: 'Erro transcrição',
};

export const getErrorLabel = (tipo: string) => ERROR_LABELS[tipo] || tipo;

export function useUnreadErrors() {
  const { tenantId } = useAuth();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['conversation-errors-unread', tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase
        .from('conversation_errors' as any)
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('requer_humano', true)
        .eq('visualizado', false)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data || []) as unknown as ConversationError[];
    },
    enabled: !!tenantId,
    refetchInterval: 30000,
  });

  // Realtime subscription
  useEffect(() => {
    if (!tenantId) return;
    const channel = supabase
      .channel('conversation-errors-realtime')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'conversation_errors',
      }, () => {
        qc.invalidateQueries({ queryKey: ['conversation-errors-unread'] });
        qc.invalidateQueries({ queryKey: ['conversation-errors-all'] });
        qc.invalidateQueries({ queryKey: ['conversation-errors-stats'] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [tenantId, qc]);

  return query;
}

export function useConversationErrors(filters?: {
  tipo_erro?: string;
  fase_atual?: number;
  autocorrigido?: boolean;
  dateFrom?: string;
  dateTo?: string;
}) {
  const { tenantId } = useAuth();
  return useQuery<ConversationError[]>({
    queryKey: ['conversation-errors-all', tenantId, filters],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase
        .from('conversation_errors' as any)
        .select('*')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(200);
      if (filters?.tipo_erro) q = q.eq('tipo_erro', filters.tipo_erro);
      if (filters?.fase_atual) q = q.eq('fase_atual', filters.fase_atual);
      if (filters?.autocorrigido !== undefined) q = q.eq('autocorrigido', filters.autocorrigido);
      if (filters?.dateFrom) q = q.gte('created_at', filters.dateFrom);
      if (filters?.dateTo) q = q.lt('created_at', filters.dateTo);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as unknown as ConversationError[];
    },
    enabled: !!tenantId,
  });
}

export function useErrorStats() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['conversation-errors-stats', tenantId],
    queryFn: async () => {
      if (!tenantId) return { total: 0, autocorrigido: 0, requer_humano: 0, rate: 0, topError: 'N/A' };
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from('conversation_errors' as any)
        .select('tipo_erro, autocorrigido, requer_humano')
        .eq('tenant_id', tenantId)
        .gte('created_at', today.toISOString());
      if (error) throw error;
      const errors = (data || []) as any[];
      const total = errors.length;
      const autocorrigido = errors.filter(e => e.autocorrigido).length;
      const requer_humano = errors.filter(e => e.requer_humano).length;
      const typeCounts = errors.reduce((acc: Record<string, number>, e: any) => {
        acc[e.tipo_erro] = (acc[e.tipo_erro] || 0) + 1;
        return acc;
      }, {});
      const topError = Object.entries(typeCounts).sort((a, b) => (b[1] as number) - (a[1] as number))[0]?.[0] || 'N/A';
      return { total, autocorrigido, requer_humano, rate: total > 0 ? (autocorrigido / total * 100) : 100, topError };
    },
    enabled: !!tenantId,
  });
}

export function useMarkErrorRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (errorId: string) => {
      const { error } = await supabase
        .from('conversation_errors' as any)
        .update({ visualizado: true })
        .eq('id', errorId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conversation-errors-unread'] });
      qc.invalidateQueries({ queryKey: ['conversation-errors-all'] });
    },
  });
}
