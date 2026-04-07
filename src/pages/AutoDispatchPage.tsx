import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Clock, Zap, Pause, Play, Settings, MessageSquare, AlertTriangle, CheckCircle, Send } from 'lucide-react';
import { toast } from 'sonner';

const DEFAULT_TRIGGERS = [
  { id: 1, name: 'Primeiro contato', description: 'No primeiro dia útil após cadastro do caso', delay: '1 dia útil', enabled: true, icon: Send },
  { id: 2, name: 'Sem resposta (3 dias)', description: 'Lembrete com tom diferente após 3 dias sem resposta', delay: '3 dias', enabled: true, icon: Clock },
  { id: 3, name: 'Dia da promessa', description: 'Lembrete automático às 8h no dia da promessa', delay: 'Dia D às 8h', enabled: true, icon: AlertTriangle },
  { id: 4, name: 'Promessa vencida', description: 'Segundo lembrete se não pagou até 18h', delay: 'Dia D às 18h', enabled: true, icon: AlertTriangle },
  { id: 5, name: 'Sem resposta (7 dias)', description: 'Mensagem final sobre outras medidas', delay: '7 dias', enabled: true, icon: MessageSquare },
  { id: 6, name: 'Parcela vencida', description: 'Julia entra em contato automaticamente', delay: 'Dia seguinte', enabled: true, icon: Zap },
];

export default function AutoDispatchPage() {
  const [triggers, setTriggers] = useState(DEFAULT_TRIGGERS);
  const [globalEnabled, setGlobalEnabled] = useState(true);
  const [startHour, setStartHour] = useState('08:00');
  const [endHour, setEndHour] = useState('18:00');
  const [satStartHour, setSatStartHour] = useState('08:00');
  const [satEndHour, setSatEndHour] = useState('12:00');
  const [interval, setIntervalSec] = useState(30);

  const toggleTrigger = (id: number) => {
    setTriggers(prev => prev.map(t => t.id === id ? { ...t, enabled: !t.enabled } : t));
  };

  const handleSave = () => {
    toast.success('Configurações de disparo automático salvas');
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Disparo Automático</h1>
            <p className="text-sm text-muted-foreground mt-1">Configure a régua de cobrança automática da Julia</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Label htmlFor="global-toggle" className="text-sm">Ativo</Label>
              <Switch id="global-toggle" checked={globalEnabled} onCheckedChange={setGlobalEnabled} />
            </div>
            <Button onClick={handleSave}><Settings className="h-4 w-4 mr-1.5" /> Salvar</Button>
          </div>
        </div>

        {/* Dashboard Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10"><MessageSquare className="h-5 w-5 text-primary" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Casos na Fila</p>
                <p className="text-xl font-bold">—</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-amber-500/10"><Clock className="h-5 w-5 text-amber-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Próximo Disparo</p>
                <p className="text-xl font-bold">—</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-emerald-500/10"><CheckCircle className="h-5 w-5 text-emerald-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Disparos Hoje</p>
                <p className="text-xl font-bold">—</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-blue-500/10"><Zap className="h-5 w-5 text-blue-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Taxa de Resposta</p>
                <p className="text-xl font-bold">—</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Schedule Config */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Horários Permitidos</CardTitle>
            <CardDescription>Mensagens serão enviadas apenas dentro desses horários</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-medium">Segunda a Sexta</Label>
                <div className="flex items-center gap-2">
                  <Input type="time" value={startHour} onChange={e => setStartHour(e.target.value)} className="w-28" />
                  <span className="text-sm text-muted-foreground">até</span>
                  <Input type="time" value={endHour} onChange={e => setEndHour(e.target.value)} className="w-28" />
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Sábado</Label>
                <div className="flex items-center gap-2">
                  <Input type="time" value={satStartHour} onChange={e => setSatStartHour(e.target.value)} className="w-28" />
                  <span className="text-sm text-muted-foreground">até</span>
                  <Input type="time" value={satEndHour} onChange={e => setSatEndHour(e.target.value)} className="w-28" />
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-medium">Intervalo mínimo entre disparos (segundos)</Label>
              <Input type="number" min={10} max={300} value={interval} onChange={e => setIntervalSec(Number(e.target.value))} className="w-28" />
            </div>
            <p className="text-xs text-muted-foreground">Domingos e feriados: nenhum disparo automático.</p>
          </CardContent>
        </Card>

        {/* Trigger Rules */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Régua de Cobrança Automática</CardTitle>
            <CardDescription>6 gatilhos que a Julia executa automaticamente seguindo tom humano e empático</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {triggers.map((trigger, idx) => {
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
                  {idx < triggers.length - 1 && <Separator />}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Pause by portfolio */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Controle por Carteira</CardTitle>
            <CardDescription>Pause ou retome disparos por carteira específica</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">As carteiras do sistema serão listadas aqui com botão para pausar/retomar individualmente.</p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
