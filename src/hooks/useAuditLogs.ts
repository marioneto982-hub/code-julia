import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Types
export interface AuditLog {
  id: string;
  log_number: string | null;
  event_category: string | null;
  entity_type: string;
  action: string;
  event_label: string | null;
  criticality: string | null;
  user_id: string | null;
  user_email: string | null;
  actor_name: string | null;
  actor_type: string | null;
  actor_profile: string | null;
  ip_address: string | null;
  case_id: string | null;
  case_number: string | null;
  debtor_id: string | null;
  debtor_name: string | null;
  wallet_id: string | null;
  wallet_name: string | null;
  target_entity_type: string | null;
  target_entity_id: string | null;
  target_entity_label: string | null;
  action_description: string | null;
  context: Record<string, any> | null;
  old_value: Record<string, any> | null;
  new_value: Record<string, any> | null;
  before_state: Record<string, any> | null;
  after_state: Record<string, any> | null;
  diff: Record<string, any> | null;
  approval_id: string | null;
  session_id: string | null;
  source: string | null;
  tenant_id: string | null;
  occurred_at: string | null;
  created_at: string;
}

// Constants
export const EVENT_CATEGORIES = [
  { id: "authentication", label: "Autenticação", color: "blue" },
  { id: "cases", label: "Casos", color: "teal" },
  { id: "debtor", label: "Dados Cadastrais", color: "purple" },
  { id: "import", label: "Importação", color: "amber" },
  { id: "communication", label: "Comunicação", color: "teal" },
  { id: "negotiation", label: "Negociação", color: "purple" },
  { id: "documents", label: "Documentos", color: "blue" },
  { id: "boletos", label: "Boletos", color: "amber" },
  { id: "approvals", label: "Aprovações", color: "red" },
  { id: "access_control", label: "Controle de Acesso", color: "red" },
  { id: "data_export", label: "Exportação de Dados", color: "orange" },
  { id: "system", label: "Sistema", color: "gray" },
] as const;

export const CRITICALITY_CONFIG: Record<string, { label: string; color: string }> = {
  low: { label: "Baixo", color: "bg-muted text-muted-foreground" },
  medium: { label: "Médio", color: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200" },
  high: { label: "Alto", color: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" },
  critical: { label: "Crítico", color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200" },
};

export const ACTOR_TYPE_LABELS: Record<string, string> = {
  human: "Humano",
  ai: "IA",
  system: "Sistema",
};

// Filters
export interface AuditFilters {
  event_category?: string;
  criticality?: string;
  actor_type?: string;
  case_id?: string;
  user_id?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  pageSize?: number;
}

// Hooks
export function useAuditLogs(filters: AuditFilters = {}) {
  const page = filters.page || 0;
  const pageSize = filters.pageSize || 50;

  return useQuery({
    queryKey: ["audit-logs", filters],
    queryFn: async () => {
      let query = supabase
        .from("audit_logs")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (filters.event_category) query = query.eq("event_category", filters.event_category);
      if (filters.criticality) query = query.eq("criticality", filters.criticality);
      if (filters.actor_type) query = query.eq("actor_type", filters.actor_type);
      if (filters.case_id) query = query.eq("case_id", filters.case_id);
      if (filters.user_id) query = query.eq("user_id", filters.user_id);
      if (filters.date_from) query = query.gte("occurred_at", filters.date_from);
      if (filters.date_to) query = query.lte("occurred_at", filters.date_to);
      if (filters.search) query = query.or(
        `action_description.ilike.%${filters.search}%,actor_name.ilike.%${filters.search}%,debtor_name.ilike.%${filters.search}%,case_number.ilike.%${filters.search}%`
      );

      const { data, error, count } = await query;
      if (error) throw error;
      return { logs: (data || []) as unknown as AuditLog[], totalCount: count || 0 };
    },
  });
}

export function useAuditStats() {
  return useQuery({
    queryKey: ["audit-stats"],
    queryFn: async () => {
      const now = new Date();
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const { data: all, count: total } = await supabase
        .from("audit_logs")
        .select("*", { count: "exact" })
        .gte("occurred_at", thirtyDaysAgo);

      const logs = (all || []) as unknown as AuditLog[];
      const critical = logs.filter(l => l.criticality === "critical").length;
      const high = logs.filter(l => l.criticality === "high").length;
      const failures = logs.filter(l =>
        l.action?.includes("failed") || l.action?.includes("failure")
      ).length;
      const exports = logs.filter(l => l.event_category === "data_export").length;
      const denied = logs.filter(l => l.action?.includes("access_denied")).length;

      return { total: total || 0, critical, high, failures, exports, denied };
    },
  });
}

export function useCaseAuditLogs(caseId: string | undefined) {
  return useQuery({
    queryKey: ["audit-logs-case", caseId],
    enabled: !!caseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("case_id", caseId!)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data || []) as unknown as AuditLog[];
    },
  });
}

export function useUserAuditLogs(userId: string | undefined) {
  return useQuery({
    queryKey: ["audit-logs-user", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data || []) as unknown as AuditLog[];
    },
  });
}

export function useAuditMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { action: string; [key: string]: any }) => {
      const { data, error } = await supabase.functions.invoke("audit-logger", { body: payload });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["audit-logs"] }),
  });
}
