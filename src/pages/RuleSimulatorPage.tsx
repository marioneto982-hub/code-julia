import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Play, CheckCircle, XCircle, MessageSquare, Mail, Phone, ClipboardList } from "lucide-react";
import { useCollectionRules, useSimulateRule } from "@/hooks/useAutomation";
import { format } from "date-fns";

const CHANNEL_ICONS: Record<string, typeof MessageSquare> = { whatsapp: MessageSquare, email: Mail, sms: Phone, call_trigger: Phone, internal_task: ClipboardList };
const TONE_COLORS: Record<number, string> = { 1: 'bg-green-100 text-green-800', 2: 'bg-amber-100 text-amber-800', 3: 'bg-orange-100 text-orange-800', 4: 'bg-red-100 text-red-800' };

export default function RuleSimulatorPage() {
  const { data: rules } = useCollectionRules();
  const simulate = useSimulateRule();
  const [ruleId, setRuleId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [result, setResult] = useState<any>(null);

  const handleSimulate = () => {
    simulate.mutate({ ruleId, caseId }, {
      onSuccess: (data) => setResult(data.parsed || data.simulation_output),
    });
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Simulador de Régua</h1>
          <p className="text-sm text-muted-foreground mt-1">Teste como uma régua se comportaria em um caso real sem executar ações</p>
        </div>

        <Card>
          <CardContent className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Régua</Label>
                <Select value={ruleId} onValueChange={setRuleId}>
                  <SelectTrigger><SelectValue placeholder="Selecione uma régua" /></SelectTrigger>
                  <SelectContent>
                    {(rules || []).map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>ID do Caso</Label>
                <Input value={caseId} onChange={e => setCaseId(e.target.value)} placeholder="UUID do caso" />
              </div>
            </div>
            <Button onClick={handleSimulate} disabled={!ruleId || !caseId || simulate.isPending}>
              <Play className="h-4 w-4 mr-2" />{simulate.isPending ? 'Simulando...' : 'Simular'}
            </Button>
          </CardContent>
        </Card>

        {result && (
          <div className="space-y-4">
            <div className="flex gap-4">
              <Card className="flex-1"><CardContent className="p-4 text-center"><p className="text-2xl font-bold">{result.total_steps}</p><p className="text-xs text-muted-foreground">Total de etapas</p></CardContent></Card>
              <Card className="flex-1"><CardContent className="p-4 text-center"><p className="text-2xl font-bold text-green-600">{result.eligible_steps}</p><p className="text-xs text-muted-foreground">Elegíveis</p></CardContent></Card>
              <Card className="flex-1"><CardContent className="p-4 text-center"><p className="text-2xl font-bold text-red-600">{result.total_steps - result.eligible_steps}</p><p className="text-xs text-muted-foreground">Bloqueadas</p></CardContent></Card>
            </div>

            <Card>
              <CardHeader><CardTitle className="text-sm">Timeline de Execução Simulada</CardTitle></CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {(result.steps || []).map((step: any, i: number) => {
                    const Icon = CHANNEL_ICONS[step.channel] || MessageSquare;
                    return (
                      <div key={i} className="flex items-start gap-3">
                        <div className="flex flex-col items-center shrink-0">
                          <div className={`h-8 w-8 rounded-full flex items-center justify-center ${step.eligible ? 'bg-green-100' : 'bg-red-100'}`}>
                            {step.eligible ? <CheckCircle className="h-4 w-4 text-green-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
                          </div>
                          {i < result.steps.length - 1 && <div className="w-px h-8 bg-border" />}
                        </div>
                        <Card className={`flex-1 ${!step.eligible ? 'opacity-60' : ''}`}>
                          <CardContent className="p-3">
                            <div className="flex items-center gap-2 mb-1">
                              <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                              <span className="text-sm font-medium">{step.step_name}</span>
                              <Badge className={TONE_COLORS[step.tone_level] + ' text-[10px]'}>Tom {step.tone_level}</Badge>
                              <span className="text-[10px] text-muted-foreground">{format(new Date(step.scheduled_date), 'dd/MM/yy')}</span>
                            </div>
                            {!step.eligible && <p className="text-xs text-destructive">{step.reason}</p>}
                            {step.guardrails && (
                              <div className="flex gap-1 mt-1 flex-wrap">
                                {step.guardrails.map((g: any, gi: number) => (
                                  <Badge key={gi} variant="outline" className={`text-[9px] ${g.passed ? 'border-green-300' : 'border-red-300 text-destructive'}`}>
                                    {g.passed ? '✓' : '✗'} {g.name}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
