import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface CaseCall {
  id: string;
  call_sid: string | null;
  case_id: string;
  debtor_id: string;
  operator_id: string;
  dialing_queue_id: string | null;
  from_number: string;
  to_number: string;
  call_status: string;
  direction: string;
  duration_seconds: number | null;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  recording_path: string | null;
  transcription_status: string;
  transcription_text: string | null;
  sentiment_analysis: Record<string, unknown> | null;
  detected_intent: string | null;
  ai_call_summary: string | null;
  post_call_result: string | null;
  post_call_notes: string | null;
  follow_up_scheduled_at: string | null;
  provider: string;
  out_of_window: boolean;
  tenant_id: string;
  created_at: string;
}

export interface DialingQueue {
  id: string;
  name: string;
  operator_id: string;
  wallet_id: string | null;
  priority_strategy: string;
  status: string;
  total_cases: number;
  called_count: number;
  answered_count: number;
  no_answer_count: number;
  current_case_id: string | null;
  cases_order: string[];
  started_at: string | null;
  completed_at: string | null;
  tenant_id: string;
  created_at: string;
}

export interface VoIPConfig {
  id: string;
  tenant_id: string;
  provider: string;
  default_from_number: string | null;
  caller_id_strategy: string;
  max_concurrent_calls_per_operator: number;
  call_recording_enabled: boolean;
  recording_retention_days: number;
  transcription_enabled: boolean;
  transcription_provider: string;
  auto_sentiment_analysis: boolean;
  inter_call_pause_seconds: number;
  respect_contact_window: boolean;
  recording_warning_message: string | null;
  active: boolean;
}

export function useCaseCalls(caseId: string | undefined) {
  return useQuery({
    queryKey: ["case-calls", caseId],
    queryFn: async () => {
      if (!caseId) return [];
      const { data, error } = await (supabase as any)
        .from("case_calls")
        .select("*")
        .eq("case_id", caseId)
        .order("started_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as CaseCall[];
    },
    enabled: !!caseId,
  });
}

export function useCallHistory(filters?: { operatorId?: string; result?: string; limit?: number }) {
  return useQuery({
    queryKey: ["call-history", filters],
    queryFn: async () => {
      let query = (supabase as any)
        .from("case_calls")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(filters?.limit || 100);
      if (filters?.operatorId) query = query.eq("operator_id", filters.operatorId);
      if (filters?.result) query = query.eq("post_call_result", filters.result);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as CaseCall[];
    },
  });
}

export function useDialingQueues(status?: string) {
  return useQuery({
    queryKey: ["dialing-queues", status],
    queryFn: async () => {
      let query = (supabase as any)
        .from("dialing_queues")
        .select("*")
        .order("created_at", { ascending: false });
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as DialingQueue[];
    },
  });
}

export function useVoIPConfig() {
  return useQuery({
    queryKey: ["voip-config"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("voip_configs")
        .select("*")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as VoIPConfig | null;
    },
  });
}

export function useCallStats() {
  return useQuery({
    queryKey: ["call-stats"],
    queryFn: async () => {
      const today = new Date().toISOString().split("T")[0];
      const { data: todayCalls } = await (supabase as any)
        .from("case_calls")
        .select("id, call_status, duration_seconds, post_call_result")
        .gte("started_at", today);

      const calls = (todayCalls || []) as Array<{
        id: string;
        call_status: string;
        duration_seconds: number | null;
        post_call_result: string | null;
      }>;
      const total = calls.length;
      const answered = calls.filter((c) =>
        ["completed", "in_progress"].includes(c.call_status) && c.duration_seconds && c.duration_seconds > 0
      ).length;
      const noAnswer = calls.filter((c) => c.call_status === "no_answer").length;
      const avgDuration = calls.filter((c) => c.duration_seconds)
        .reduce((sum, c) => sum + (c.duration_seconds || 0), 0) / (answered || 1);

      return {
        totalToday: total,
        answeredToday: answered,
        noAnswerToday: noAnswer,
        answerRate: total > 0 ? Math.round((answered / total) * 100) : 0,
        avgDurationSeconds: Math.round(avgDuration),
      };
    },
  });
}

export function useInitiateCall() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { caseId: string; toNumber: string; fromNumber?: string }) => {
      const { data, error } = await supabase.functions.invoke("initiate-call", { body: params });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["case-calls"] });
      queryClient.invalidateQueries({ queryKey: ["call-stats"] });
    },
  });
}

export function useRegisterPostCall() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      callId: string;
      result: string;
      notes?: string;
      followUpAt?: string;
      promiseData?: { value: number; date: string };
    }) => {
      const { data, error } = await supabase.functions.invoke("register-post-call", { body: params });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["case-calls"] });
      queryClient.invalidateQueries({ queryKey: ["call-history"] });
      queryClient.invalidateQueries({ queryKey: ["call-stats"] });
      queryClient.invalidateQueries({ queryKey: ["dialing-queues"] });
    },
  });
}

export function useCreateDialingQueue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      name: string;
      walletId?: string;
      priorityStrategy?: string;
      filters?: { stages?: string[]; minScore?: number; minValue?: number };
    }) => {
      const { data, error } = await supabase.functions.invoke("create-dialing-queue", { body: params });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dialing-queues"] });
    },
  });
}
