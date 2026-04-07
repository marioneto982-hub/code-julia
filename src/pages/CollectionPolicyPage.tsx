import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Shield, Clock, AlertTriangle, Users } from "lucide-react";
import { useCollectionPolicy, useUpsertCollectionPolicy } from "@/hooks/useAutomation";
import { Checkbox } from "@/components/ui/checkbox";

const WEEKDAY_LABELS: Record<number, string> = { 0: 'Dom', 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' };

export default function CollectionPolicyPage() {
  const { data: policy, isLoading } = useCollectionPolicy();
  const upsert = useUpsertCollectionPolicy();
  const [form, setForm] = useState({
    max_whatsapp_per_day: 2, max_email_per_day: 1, max_sms_per_day: 2,
    max_weekly_attempts: 5, min_channel_interval_hours: 24,
    execution_window_start: '08:00', execution_window_end: '20:00',
    allowed_weekdays: [1, 2, 3, 4, 5],
    block_on_contestation: true, block_on_active_promise: true,
    block_on_active_agreement: true, block_on_hostility: true,
    escalate_after_no_response: 5, escalate_after_broken_promises: 2,
    approval_deadline_hours: 48,
  });

  useEffect(() => {
    if (policy) {
      setForm({
        max_whatsapp_per_day: policy.max_whatsapp_per_day ?? 2,
        max_email_per_day: policy.max_email_per_day ?? 1,
        max_sms_per_day: policy.max_sms_per_day ?? 2,
        max_weekly_attempts: policy.max_weekly_attempts ?? 5,
        min_channel_interval_hours: policy.min_channel_interval_hours ?? 24,
        execution_window_start: policy.execution_window_start ?? '08:00',
        execution_window_end: policy.execution_window_end ?? '20:00',
        allowed_weekdays: policy.allowed_weekdays ?? [1, 2, 3, 4, 5],
        block_on_contestation: policy.block_on_contestation ?? true,
        block_on_active_promise: policy.block_on_active_promise ?? true,
        block_on_active_agreement: policy.block_on_active_agreement ?? true,
        block_on_hostility: policy.block_on_hostility ?? true,
        escalate_after_no_response: policy.escalate_after_no_response ?? 5,
        escalate_after_broken_promises: policy.escalate_after_broken_promises ?? 2,
        approval_deadline_hours: policy.approval_deadline_hours ?? 48,
      });
    }
  }, [policy]);

  const toggleWeekday = (day: number) => {
    setForm(p => ({
      ...p,
      allowed_weekdays: p.allowed_weekdays.includes(day)
        ? p.allowed_weekdays.filter(d => d !== day)
        : [...p.allowed_weekdays, day].sort(),
    }));
  };

  if (isLoading) return <AppLayout><div className="space-y-4">{[1,2,3].map(i => <Skeleton key={i} className="h-40 w-full" />)}</div></AppLayout>;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Política de Cobrança</h1>
          <p className="text-sm text-muted-foreground mt-1">Configurações globais de limites e proteções para automação</p>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Clock className="h-4 w-4" />Limites de Frequência</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div><Label className="text-xs">WhatsApp/dia</Label><Input type="number" value={form.max_whatsapp_per_day} onChange={e => setForm(p => ({ ...p, max_whatsapp_per_day: +e.target.value }))} /></div>
              <div><Label className="text-xs">E-mail/dia</Label><Input type="number" value={form.max_email_per_day} onChange={e => setForm(p => ({ ...p, max_email_per_day: +e.target.value }))} /></div>
              <div><Label className="text-xs">SMS/dia</Label><Input type="number" value={form.max_sms_per_day} onChange={e => setForm(p => ({ ...p, max_sms_per_day: +e.target.value }))} /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label className="text-xs">Tentativas/semana</Label><Input type="number" value={form.max_weekly_attempts} onChange={e => setForm(p => ({ ...p, max_weekly_attempts: +e.target.value }))} /></div>
              <div><Label className="text-xs">Intervalo mínimo (horas)</Label><Input type="number" value={form.min_channel_interval_hours} onChange={e => setForm(p => ({ ...p, min_channel_interval_hours: +e.target.value }))} /></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Clock className="h-4 w-4" />Janela de Execução</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><Label className="text-xs">Início</Label><Input type="time" value={form.execution_window_start} onChange={e => setForm(p => ({ ...p, execution_window_start: e.target.value }))} /></div>
              <div><Label className="text-xs">Fim</Label><Input type="time" value={form.execution_window_end} onChange={e => setForm(p => ({ ...p, execution_window_end: e.target.value }))} /></div>
            </div>
            <div>
              <Label className="text-xs mb-2 block">Dias permitidos</Label>
              <div className="flex gap-2">
                {[0,1,2,3,4,5,6].map(d => (
                  <button key={d} onClick={() => toggleWeekday(d)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${form.allowed_weekdays.includes(d) ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                    {WEEKDAY_LABELS[d]}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Shield className="h-4 w-4" />Bloqueios Automáticos</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between"><Label className="text-sm">Bloquear em contestação</Label><Switch checked={form.block_on_contestation} onCheckedChange={v => setForm(p => ({ ...p, block_on_contestation: v }))} /></div>
            <div className="flex items-center justify-between"><Label className="text-sm">Suspender com promessa ativa</Label><Switch checked={form.block_on_active_promise} onCheckedChange={v => setForm(p => ({ ...p, block_on_active_promise: v }))} /></div>
            <div className="flex items-center justify-between"><Label className="text-sm">Suspender com acordo ativo</Label><Switch checked={form.block_on_active_agreement} onCheckedChange={v => setForm(p => ({ ...p, block_on_active_agreement: v }))} /></div>
            <div className="flex items-center justify-between"><Label className="text-sm">Bloquear devedores hostis</Label><Switch checked={form.block_on_hostility} onCheckedChange={v => setForm(p => ({ ...p, block_on_hostility: v }))} /></div>
            <Separator />
            <p className="text-xs text-muted-foreground">Tom nível 4 sempre requer aprovação (não desativável)</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4" />Escalonamento</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><Label className="text-xs">Escalar após N sem resposta</Label><Input type="number" value={form.escalate_after_no_response} onChange={e => setForm(p => ({ ...p, escalate_after_no_response: +e.target.value }))} /></div>
              <div><Label className="text-xs">Escalar após N promessas quebradas</Label><Input type="number" value={form.escalate_after_broken_promises} onChange={e => setForm(p => ({ ...p, escalate_after_broken_promises: +e.target.value }))} /></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Users className="h-4 w-4" />Aprovações</CardTitle></CardHeader>
          <CardContent>
            <div><Label className="text-xs">Prazo máximo de aprovação (horas)</Label><Input type="number" value={form.approval_deadline_hours} onChange={e => setForm(p => ({ ...p, approval_deadline_hours: +e.target.value }))} /></div>
          </CardContent>
        </Card>

        <Button onClick={() => upsert.mutate(form)} disabled={upsert.isPending} className="w-full">
          {upsert.isPending ? 'Salvando...' : 'Salvar Política'}
        </Button>
      </div>
    </AppLayout>
  );
}
