import { FunctionsFetchError } from '@supabase/functions-js';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { translateFunctionsInvokeFailure } from '@/lib/supabase-functions-errors';

function q(table: string) { return (supabase as any).from(table); }

export interface Boleto {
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

export interface BoletoEvent {
  id: string; boleto_id: string; event_type: string; description: string;
  previous_status: string | null; new_status: string | null;
  performed_by: string | null; performer_type: string; metadata: any;
  created_at: string;
}

export const BOLETO_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: 'Rascunho', color: 'bg-muted text-muted-foreground' },
  issued: { label: 'Emitido', color: 'bg-blue-100 text-blue-800' },
  sent: { label: 'Enviado', color: 'bg-teal-100 text-teal-800' },
  viewed: { label: 'Visualizado', color: 'bg-purple-100 text-purple-800' },
  paid: { label: 'Pago', color: 'bg-emerald-100 text-emerald-800' },
  partially_paid: { label: 'Pago parcial', color: 'bg-teal-100 text-teal-800' },
  overdue: { label: 'Vencido', color: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelado', color: 'bg-muted text-muted-foreground' },
  replaced: { label: 'Substituído', color: 'bg-muted text-muted-foreground' },
  reissued: { label: 'Reemitido', color: 'bg-blue-100 text-blue-800' },
};

export const CONTEXT_LABELS: Record<string, string> = {
  agreement_installment: 'Parcela de acordo',
  agreement_entry: 'Entrada de acordo',
  payment_promise: 'Promessa de pagamento',
  upfront_proposal: 'Proposta à vista',
  debt_direct: 'Cobrança direta',
};

export function useAllBoletos(filters?: { status?: string }) {
  return useQuery({
    queryKey: ['boletos-all', filters],
    queryFn: async () => {
      let query = q('boletos').select('*').order('due_date', { ascending: true }).limit(500);
      if (filters?.status) query = query.eq('status', filters.status);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as Boleto[];
    },
  });
}

export function useBoletoEvents(boletoId: string | undefined) {
  return useQuery({
    queryKey: ['boleto-events', boletoId],
    queryFn: async () => {
      const { data, error } = await q('boleto_events')
        .select('*').eq('boleto_id', boletoId!).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as BoletoEvent[];
    },
    enabled: !!boletoId,
  });
}

export function useBoletoAlertConfig() {
  return useQuery({
    queryKey: ['boleto-alert-config'],
    queryFn: async () => {
      const { data, error } = await q('boleto_alert_config').select('*').limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useBoletoMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { action: string; [key: string]: any }) => {
      const { data, error } = await supabase.functions.invoke('boleto-engine', { body: params });
      if (error) {
        if (error instanceof FunctionsFetchError) throw translateFunctionsInvokeFailure(error);
        throw error;
      }
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['case-boletos'] });
      qc.invalidateQueries({ queryKey: ['boletos-all'] });
      qc.invalidateQueries({ queryKey: ['boleto-events'] });
    },
  });
}
