import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface NegativationRecord {
  id: string;
  negativation_number: string;
  case_id: string;
  debtor_id: string;
  debt_id: string;
  wallet_id: string | null;
  tenant_id: string;
  provider: string;
  debt_value: number;
  debt_origin_date: string;
  debt_due_date: string;
  days_overdue: number;
  status: string;
  prior_notification_sent_at: string | null;
  prior_notification_deadline: string | null;
  approval_request_id: string | null;
  approved_at: string | null;
  submitted_at: string | null;
  provider_reference_id: string | null;
  activated_at: string | null;
  payment_received_at: string | null;
  removal_deadline: string | null;
  removed_at: string | null;
  anuencia_letter_path: string | null;
  expiration_date: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  failed_at: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProtestRecord {
  id: string;
  protest_number: string;
  case_id: string;
  debtor_id: string;
  debt_id: string;
  wallet_id: string | null;
  tenant_id: string;
  provider: string;
  cartorio_name: string | null;
  cartorio_city: string | null;
  cartorio_state: string | null;
  debt_value: number;
  debt_due_date: string;
  status: string;
  approval_request_id: string | null;
  approved_at: string | null;
  submitted_at: string | null;
  provider_reference_id: string | null;
  intimation_date: string | null;
  payment_window_deadline: string | null;
  activated_at: string | null;
  cartorio_protocol: string | null;
  payment_received_at: string | null;
  cancelled_at: string | null;
  cancellation_costs: number | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
}

export function useNegativationRecords(filters: { status?: string; case_id?: string } = {}) {
  return useQuery({
    queryKey: ["negativation-records", filters],
    queryFn: async () => {
      let query = supabase
        .from("negativation_records")
        .select("*")
        .order("created_at", { ascending: false });

      if (filters.status) query = query.eq("status", filters.status);
      if (filters.case_id) query = query.eq("case_id", filters.case_id);

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as NegativationRecord[];
    },
  });
}

export function useProtestRecords(filters: { status?: string; case_id?: string } = {}) {
  return useQuery({
    queryKey: ["protest-records", filters],
    queryFn: async () => {
      let query = supabase
        .from("protest_records")
        .select("*")
        .order("created_at", { ascending: false });

      if (filters.status) query = query.eq("status", filters.status);
      if (filters.case_id) query = query.eq("case_id", filters.case_id);

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as ProtestRecord[];
    },
  });
}

export function useNegativationStats() {
  return useQuery({
    queryKey: ["negativation-stats"],
    queryFn: async () => {
      const { data: negData } = await supabase
        .from("negativation_records")
        .select("status, debt_value");

      const { data: proData } = await supabase
        .from("protest_records")
        .select("status, debt_value");

      const negs = (negData || []) as unknown as { status: string; debt_value: number }[];
      const pros = (proData || []) as unknown as { status: string; debt_value: number }[];

      const activeNegs = negs.filter((n) => n.status === "active");
      const activePros = pros.filter((p) => ["submitted", "intimation_sent", "payment_window_open", "active"].includes(p.status));
      const pendingRemoval = negs.filter((n) => n.status === "payment_received");
      const pendingNotification = negs.filter((n) => n.status === "pending_notification" || n.status === "notification_sent");

      return {
        activeNegativations: activeNegs.length,
        activeNegativationsValue: activeNegs.reduce((s, n) => s + n.debt_value, 0),
        activeProtests: activePros.length,
        activeProtestsValue: activePros.reduce((s, p) => s + p.debt_value, 0),
        pendingRemoval: pendingRemoval.length,
        pendingNotification: pendingNotification.length,
        totalNegativatedValue: negs.filter((n) => ["active", "payment_received"].includes(n.status)).reduce((s, n) => s + n.debt_value, 0),
      };
    },
  });
}

export function useNegativationConfig() {
  return useQuery({
    queryKey: ["negativation-config"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("negativation_configs")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useProtestConfig() {
  return useQuery({
    queryKey: ["protest-config"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("protest_configs")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useCheckEligibility() {
  return useMutation({
    mutationFn: async (params: { case_id: string; debt_id: string; tenant_id: string }) => {
      const { data, error } = await supabase.functions.invoke("check-negativation-eligibility", {
        body: params,
      });
      if (error) throw error;
      return data as { eligible: boolean; reasons: string[] };
    },
  });
}

export function useSubmitNegativation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { negativation_id: string; action: string }) => {
      const { data, error } = await supabase.functions.invoke("submit-negativation", {
        body: params,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["negativation-records"] });
      qc.invalidateQueries({ queryKey: ["negativation-stats"] });
    },
  });
}

export function useSubmitProtest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { protest_id: string; action: string }) => {
      const { data, error } = await supabase.functions.invoke("submit-protest", {
        body: params,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["protest-records"] });
      qc.invalidateQueries({ queryKey: ["negativation-stats"] });
    },
  });
}
