import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

async function fetchDashboard(action: string, params?: Record<string, unknown>) {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) throw new Error('No active session');

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/dashboard-metrics`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ action, ...params }),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Function failed: ${res.status}`);
  }
  const data = await res.json();
  return data?.data ?? data;
}

export interface ExecutiveSummary {
  total_portfolio_value: number;
  total_recovered: number;
  active_cases: number;
  active_agreements: number;
  active_agreements_value: number;
  broken_agreements: number;
  completed_agreements: number;
  active_promises: number;
  active_promises_value: number;
  broken_promises: number;
  pending_approvals: number;
  today_contacts: number;
}

export interface FunnelItem {
  stage: string;
  case_count: number;
  total_value: number;
}

export interface AgingItem {
  bucket: string;
  case_count: number;
  total_value: number;
}

export interface WalletItem {
  id: string;
  name: string;
  active_cases: number;
  total_value: number;
  recovered_value: number;
}

export interface OperationalAlerts {
  promises_due_today: number;
  promises_overdue: number;
  boletos_due_today: number;
  boletos_overdue_recent: number;
  pending_approvals: number;
  urgent_approvals: number;
  overdue_tasks: number;
  cases_without_contact_7d: number;
}

export interface PromiseDueToday {
  id: string;
  case_id: string;
  promised_value: number;
  promised_date: string;
  status: string;
  debtor_name: string;
  case_number: string;
  is_overdue: boolean;
}

export interface BoletoDueToday {
  id: string;
  boleto_number: string;
  case_id: string;
  value: number;
  due_date: string;
  status: string;
  sent_via: string | null;
  alert_sent_due_day: boolean;
  debtor_name: string;
  case_number: string;
  is_overdue: boolean;
}

export interface RecentCase {
  id: string;
  debtor_name: string;
  debtor_document: string;
  total_debt: number;
  stage: string;
  assigned_to: string | null;
  assigned_type: string | null;
  portfolio_id: string | null;
  contact_score: number;
  priority: string | null;
  next_action: string | null;
  next_action_date: string | null;
  last_contact_at: string | null;
  recovery_score: number | null;
}

function useDashboardQuery<T>(key: string, action: string, params?: Record<string, unknown>, refetchMs = 300000) {
  const { tenantId } = useAuth();
  return useQuery<T>({
    queryKey: ['dashboard', key, tenantId, params],
    queryFn: () => fetchDashboard(action, params),
    enabled: !!tenantId,
    refetchInterval: refetchMs,
    staleTime: 60000,
  });
}

export function useExecutiveSummary(dateFrom?: string, dateTo?: string) {
  return useDashboardQuery<ExecutiveSummary>(
    'executive_summary',
    'executive_summary',
    { date_from: dateFrom, date_to: dateTo },
    300000
  );
}

export function useRecoveryFunnel() {
  return useDashboardQuery<FunnelItem[]>('recovery_funnel', 'recovery_funnel', undefined, 300000);
}

export function useAgingAnalysis() {
  return useDashboardQuery<AgingItem[]>('aging_analysis', 'aging_analysis', undefined, 300000);
}

export function useWalletProductivity() {
  return useDashboardQuery<WalletItem[]>('wallet_productivity', 'wallet_productivity', undefined, 300000);
}

export function useOperationalAlerts() {
  return useDashboardQuery<OperationalAlerts>('operational_alerts', 'operational_alerts', undefined, 120000);
}

export function usePromisesDueToday() {
  return useDashboardQuery<PromiseDueToday[]>('promises_due_today', 'promises_due_today', undefined, 120000);
}

export function useBoletosDueToday() {
  return useDashboardQuery<BoletoDueToday[]>('boletos_due_today', 'boletos_due_today', undefined, 120000);
}

export function useRecentCases() {
  return useDashboardQuery<RecentCase[]>('recent_cases', 'recent_cases', undefined, 120000);
}

export function formatCurrency(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const STAGE_LABELS: Record<string, string> = {
  novo: 'Novo',
  contato_inicial: 'Contato Inicial',
  em_negociacao: 'Em Negociação',
  proposta_enviada: 'Proposta Enviada',
  acordo: 'Acordo',
  pagamento: 'Pagamento',
  inadimplente: 'Inadimplente',
  encerrado: 'Encerrado',
  juridico: 'Jurídico',
  contestacao: 'Contestação',
};

export const STAGE_COLORS: Record<string, string> = {
  novo: 'bg-muted-foreground',
  contato_inicial: 'bg-[hsl(var(--status-info))]',
  em_negociacao: 'bg-[hsl(var(--status-pending))]',
  proposta_enviada: 'bg-[hsl(var(--status-warning))]',
  acordo: 'bg-[hsl(var(--stage-agreement))]',
  pagamento: 'bg-[hsl(var(--status-success))]',
  inadimplente: 'bg-[hsl(var(--status-danger))]',
  encerrado: 'bg-muted-foreground',
  juridico: 'bg-[hsl(var(--stage-legal))]',
  contestacao: 'bg-[hsl(var(--status-pending))]',
};
