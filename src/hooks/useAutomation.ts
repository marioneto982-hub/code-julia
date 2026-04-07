import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

// ─── Collection Rules ───
export function useCollectionRules() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['collection-rules', tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('collection_rules')
        .select('*')
        .eq('tenant_id', tenantId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useCollectionRule(ruleId: string | undefined) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['collection-rule', ruleId],
    enabled: !!ruleId && !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('collection_rules')
        .select('*')
        .eq('id', ruleId!)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateCollectionRule() {
  const qc = useQueryClient();
  const { tenantId, user } = useAuth();
  return useMutation({
    mutationFn: async (values: { name: string; description?: string; rule_status?: string; requires_approval?: boolean; max_executions_per_case?: number; reentry_allowed?: boolean; reentry_wait_days?: number; global_conditions?: any; wallet_scope?: string[]; portfolio_id?: string }) => {
      const { data, error } = await supabase
        .from('collection_rules')
        .insert({
          tenant_id: tenantId!,
          name: values.name,
          description: values.description,
          rule_status: (values.rule_status || 'draft') as any,
          requires_approval: values.requires_approval || false,
          max_executions_per_case: values.max_executions_per_case || 10,
          reentry_allowed: values.reentry_allowed || false,
          reentry_wait_days: values.reentry_wait_days || 7,
          global_conditions: values.global_conditions || [],
          created_by: user?.id,
          portfolio_id: values.portfolio_id || null,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['collection-rules'] });
      toast.success('Régua criada com sucesso');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

export function useUpdateCollectionRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...values }: { id: string; [key: string]: any }) => {
      const { error } = await supabase.from('collection_rules').update(values).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['collection-rules'] });
      toast.success('Régua atualizada');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Rule Steps ───
export function useRuleSteps(ruleId: string | undefined) {
  return useQuery({
    queryKey: ['rule-steps', ruleId],
    enabled: !!ruleId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('collection_rule_steps')
        .select('*')
        .eq('rule_id', ruleId!)
        .order('step_order', { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateRuleStep() {
  const qc = useQueryClient();
  const { tenantId } = useAuth();
  return useMutation({
    mutationFn: async (values: { rule_id: string; step_order: number; step_name: string; channel?: string; tone_level?: number; wait_days_after_previous?: number; [key: string]: any }) => {
      const { data, error } = await supabase
        .from('collection_rule_steps')
        .insert({ ...values, tenant_id: tenantId! } as any)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ['rule-steps', v.rule_id] });
      toast.success('Etapa adicionada');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

export function useDeleteRuleStep() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ruleId }: { id: string; ruleId: string }) => {
      const { error } = await supabase.from('collection_rule_steps').delete().eq('id', id);
      if (error) throw error;
      return ruleId;
    },
    onSuccess: (ruleId) => {
      qc.invalidateQueries({ queryKey: ['rule-steps', ruleId] });
      toast.success('Etapa removida');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Collection Policy ───
export function useCollectionPolicy() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['collection-policy', tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('collection_policy')
        .select('*')
        .eq('tenant_id', tenantId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useUpsertCollectionPolicy() {
  const qc = useQueryClient();
  const { tenantId, user } = useAuth();
  return useMutation({
    mutationFn: async (values: Record<string, any>) => {
      const { data, error } = await supabase
        .from('collection_policy')
        .upsert({ ...values, tenant_id: tenantId!, updated_by: user?.id }, { onConflict: 'tenant_id' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['collection-policy'] });
      toast.success('Política salva');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Rule Executions (logs + queue) ───
export function useRuleExecutions(filters?: { status?: string; ruleId?: string }) {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['rule-executions', tenantId, filters],
    enabled: !!tenantId,
    queryFn: async () => {
      let q = supabase
        .from('rule_executions')
        .select('*, collection_rules(name), collection_rule_steps(step_name, channel, tone_level), collection_cases(debtor_id)')
        .eq('tenant_id', tenantId!)
        .order('scheduled_for', { ascending: false })
        .limit(200);
      if (filters?.status) q = q.eq('status', filters.status as any);
      if (filters?.ruleId) q = q.eq('rule_id', filters.ruleId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useActionQueue() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['action-queue', tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rule_executions')
        .select('*, collection_rules(name), collection_rule_steps(step_name, channel, tone_level)')
        .eq('tenant_id', tenantId!)
        .in('status', ['scheduled', 'pending_approval'])
        .order('scheduled_for', { ascending: true })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });
}

export function useApproveExecution() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('rule_executions')
        .update({ status: 'scheduled' as any, approved_by: user?.id, approved_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['action-queue'] });
      qc.invalidateQueries({ queryKey: ['rule-executions'] });
      toast.success('Ação aprovada');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

export function useCancelExecution() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase
        .from('rule_executions')
        .update({ status: 'cancelled' as any, cancelled_by: user?.id, cancellation_reason: reason })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['action-queue'] });
      qc.invalidateQueries({ queryKey: ['rule-executions'] });
      toast.success('Ação cancelada');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Automation Blocks ───
export function useAutomationBlocks() {
  const { tenantId } = useAuth();
  return useQuery({
    queryKey: ['automation-blocks', tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('automation_blocks')
        .select('*')
        .eq('tenant_id', tenantId!)
        .is('removed_at', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateBlock() {
  const qc = useQueryClient();
  const { tenantId, user } = useAuth();
  return useMutation({
    mutationFn: async (values: { target_type: string; target_id: string; channel?: string; reason: string; expires_at?: string }) => {
      const { error } = await supabase
        .from('automation_blocks')
        .insert({
          tenant_id: tenantId!,
          target_type: values.target_type as any,
          target_id: values.target_id,
          channel: (values.channel || 'all') as any,
          reason: values.reason,
          blocked_by: user?.id,
          expires_at: values.expires_at || null,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automation-blocks'] });
      toast.success('Bloqueio criado');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

export function useRemoveBlock() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase
        .from('automation_blocks')
        .update({ removed_at: new Date().toISOString(), removed_by: user?.id, removal_reason: reason })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['automation-blocks'] });
      toast.success('Bloqueio removido');
    },
    onError: (e: any) => toast.error(e.message),
  });
}

// ─── Simulation ───
export function useSimulateRule() {
  const { tenantId, user } = useAuth();
  return useMutation({
    mutationFn: async ({ ruleId, caseId }: { ruleId: string; caseId: string }) => {
      // Get rule + steps
      const [ruleRes, stepsRes, caseRes, policyRes] = await Promise.all([
        supabase.from('collection_rules').select('*').eq('id', ruleId).single(),
        supabase.from('collection_rule_steps').select('*').eq('rule_id', ruleId).order('step_order'),
        supabase.from('collection_cases').select('*').eq('id', caseId).is('deleted_at', null).single(),
        supabase.from('collection_policy').select('*').eq('tenant_id', tenantId!).maybeSingle(),
      ]);
      if (ruleRes.error) throw ruleRes.error;
      if (stepsRes.error) throw stepsRes.error;
      if (caseRes.error) throw caseRes.error;

      const steps = stepsRes.data || [];
      const caseData = caseRes.data;
      const policy = policyRes.data;

      // Simple simulation: evaluate each step
      const simulationSteps = steps.map((step: any, i: number) => {
        const guardrails: { name: string; passed: boolean; reason?: string }[] = [];
        let eligible = true;
        let reason = '';

        // Check contestation block
        if (policy?.block_on_contestation && caseData.stage === 'contestacao') {
          guardrails.push({ name: 'Bloqueio por contestação', passed: false, reason: 'Caso em contestação' });
          eligible = false;
          reason = 'Caso em estágio de contestação';
        } else {
          guardrails.push({ name: 'Bloqueio por contestação', passed: true });
        }

        // Check tone 4 approval
        if (step.tone_level === 4) {
          guardrails.push({ name: 'Tom 4 requer aprovação', passed: true, reason: 'Aprovação obrigatória será solicitada' });
        }

        // Check execution window
        guardrails.push({ name: 'Janela de execução', passed: true });

        const daysOffset = steps.slice(0, i + 1).reduce((acc: number, s: any) => acc + (s.wait_days_after_previous || 0), 0);
        const scheduledDate = new Date();
        scheduledDate.setDate(scheduledDate.getDate() + daysOffset);

        return {
          step_order: step.step_order,
          step_name: step.step_name,
          channel: step.channel,
          tone_level: step.tone_level,
          scheduled_date: scheduledDate.toISOString(),
          eligible,
          reason,
          guardrails,
        };
      });

      // Save simulation
      const { data, error } = await supabase
        .from('rule_simulation_results')
        .insert({
          rule_id: ruleId,
          case_id: caseId,
          tenant_id: tenantId!,
          simulated_by: user?.id,
          simulation_output: { steps: simulationSteps, total_steps: simulationSteps.length, eligible_steps: simulationSteps.filter((s: any) => s.eligible).length },
        })
        .select()
        .single();
      if (error) throw error;
      return { ...data, parsed: { steps: simulationSteps, total_steps: simulationSteps.length, eligible_steps: simulationSteps.filter((s: any) => s.eligible).length } };
    },
    onError: (e: any) => toast.error(e.message),
  });
}
