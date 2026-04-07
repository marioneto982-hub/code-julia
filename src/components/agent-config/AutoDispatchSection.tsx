import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Clock, Zap, MessageSquare, AlertTriangle, CheckCircle, Send } from "lucide-react";

const DEFAULT_TRIGGERS = [
  { id: 1, name: "Primeiro contato", description: "No primeiro dia útil após cadastro do caso", delay: "1 dia útil", icon: Send },
  { id: 2, name: "Sem resposta (3 dias)", description: "Lembrete com tom diferente após 3 dias sem resposta", delay: "3 dias", icon: Clock },
  { id: 3, name: "Dia da promessa", description: "Lembrete automático às 8h no dia da promessa", delay: "Dia D às 8h", icon: AlertTriangle },
  { id: 4, name: "Promessa vencida", description: "Segundo lembrete se não pagou até 18h", delay: "Dia D às 18h", icon: AlertTriangle },
  { id: 5, name: "Sem resposta (7 dias)", description: "Mensagem final sobre outras medidas", delay: "7 dias", icon: MessageSquare },
  { id: 6, name: "Parcela vencida", description: "Julia entra em contato automaticamente", delay: "Dia seguinte", icon: Zap },
];

interface AutoDispatchState {
  globalEnabled: boolean;
  startHour: string;
  endHour: string;
  satStartHour: string;
  satEndHour: string;
  intervalSec: number;
  triggers: { id: number; enabled: boolean }[];
}

interface Props {
  state: AutoDispatchState;
  onChange: (s: AutoDispatchState) => void;
}

export function AutoDispatchSection({ state, onChange }: Props) {
  const triggerStates = DEFAULT_TRIGGERS.map((t) => ({
    ...t,
    enabled: state.triggers.find((x) => x.id === t.id)?.enabled ?? true,
  }));

  const toggleTrigger = (id: number) => {
    onChange({
      ...state,
      triggers: state.triggers.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)),
    });
  };

  return (
    <>
      {/* Auto Dispatch */}
      <Card className="bg-muted/20">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Clock className="h-4 w-4" /> Disparo Automático
            </CardTitle>
            <CardDescription className="mt-1">Configuração dos horários e KPIs de disparo automático</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="dispatch-toggle" className="text-sm">Ativo</Label>
            <Switch
              id="dispatch-toggle"
              checked={state.globalEnabled}
              onCheckedChange={(v) => onChange({ ...state, globalEnabled: v })}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiMini icon={MessageSquare} iconBg="bg-primary/10" iconColor="text-primary" label="Casos na Fila" value="—" />
            <KpiMini icon={Clock} iconBg="bg-amber-500/10" iconColor="text-amber-600" label="Próximo Disparo" value="—" />
            <KpiMini icon={CheckCircle} iconBg="bg-emerald-500/10" iconColor="text-emerald-600" label="Disparos Hoje" value="—" />
            <KpiMini icon={Zap} iconBg="bg-blue-500/10" iconColor="text-blue-600" label="Taxa de Resposta" value="—" />
          </div>

          <Separator />

          {/* Schedule */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-medium">Segunda a Sexta</Label>
              <div className="flex items-center gap-2">
                <Input type="time" value={state.startHour} onChange={(e) => onChange({ ...state, startHour: e.target.value })} className="w-28" />
                <span className="text-sm text-muted-foreground">até</span>
                <Input type="time" value={state.endHour} onChange={(e) => onChange({ ...state, endHour: e.target.value })} className="w-28" />
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Sábado</Label>
              <div className="flex items-center gap-2">
                <Input type="time" value={state.satStartHour} onChange={(e) => onChange({ ...state, satStartHour: e.target.value })} className="w-28" />
                <span className="text-sm text-muted-foreground">até</span>
                <Input type="time" value={state.satEndHour} onChange={(e) => onChange({ ...state, satEndHour: e.target.value })} className="w-28" />
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">Intervalo mínimo entre disparos (segundos)</Label>
            <Input
              type="number"
              min={10}
              max={300}
              value={state.intervalSec}
              onChange={(e) => onChange({ ...state, intervalSec: Number(e.target.value) })}
              className="w-28"
            />
          </div>
          <p className="text-xs text-muted-foreground">Domingos e feriados: nenhum disparo automático.</p>
        </CardContent>
      </Card>

      {/* Collection Ruler */}
      <Card className="bg-muted/20">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Zap className="h-4 w-4" /> Régua de Cobrança
          </CardTitle>
          <CardDescription>6 gatilhos que a Julia executa automaticamente</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {triggerStates.map((trigger, idx) => {
            const Icon = trigger.icon;
            return (
              <div key={trigger.id}>
                <div className="flex items-center gap-4 p-3 rounded-md hover:bg-muted/50 transition-colors">
                  <div className="p-2 rounded-md bg-muted">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{trigger.name}</p>
                      <Badge variant="outline" className="text-[10px]">{trigger.delay}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{trigger.description}</p>
                  </div>
                  <Switch checked={trigger.enabled} onCheckedChange={() => toggleTrigger(trigger.id)} />
                </div>
                {idx < triggerStates.length - 1 && <Separator />}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </>
  );
}

function KpiMini({ icon: Icon, iconBg, iconColor, label, value }: {
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <div className={`p-2 rounded-md ${iconBg}`}>
        <Icon className={`h-4 w-4 ${iconColor}`} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-bold">{value}</p>
      </div>
    </div>
  );
}

export type { AutoDispatchState };
