import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Scale, Plus, Pencil, Pause, Play, Copy, Archive, Eye, MessageSquare, Mail, Phone, Bot, ClipboardList } from "lucide-react";
import { useCollectionRules, useCreateCollectionRule, useUpdateCollectionRule, useRuleSteps, useCreateRuleStep, useDeleteRuleStep } from "@/hooks/useAutomation";
import { format } from "date-fns";
import { toast } from "sonner";

const STATUS_LABELS: Record<string, string> = { draft: 'Rascunho', active: 'Ativa', paused: 'Pausada', archived: 'Arquivada' };
const STATUS_COLORS: Record<string, string> = { draft: 'bg-muted text-muted-foreground', active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200', paused: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200', archived: 'bg-muted text-muted-foreground' };
const CHANNEL_ICONS: Record<string, typeof MessageSquare> = { whatsapp: MessageSquare, email: Mail, sms: Phone, call_trigger: Phone, internal_task: ClipboardList };
const CHANNEL_LABELS: Record<string, string> = { whatsapp: 'WhatsApp', email: 'E-mail', sms: 'SMS', call_trigger: 'Ligação', internal_task: 'Tarefa interna' };
const TONE_LABELS: Record<number, string> = { 1: 'Cordial e resolutivo', 2: 'Objetivo e firme', 3: 'Firme com urgência', 4: 'Pré-escalonamento' };
const TONE_COLORS: Record<number, string> = { 1: 'bg-green-100 text-green-800', 2: 'bg-amber-100 text-amber-800', 3: 'bg-orange-100 text-orange-800', 4: 'bg-red-100 text-red-800' };

export default function CollectionRulesPage() {
  const { data: rules, isLoading } = useCollectionRules();
  const createRule = useCreateCollectionRule();
  const updateRule = useUpdateCollectionRule();
  const [showCreate, setShowCreate] = useState(false);
  const [editingRule, setEditingRule] = useState<string | null>(null);
  const [newRule, setNewRule] = useState({ name: '', description: '', max_executions_per_case: 10, requires_approval: false, reentry_allowed: false, reentry_wait_days: 7 });
  const [filter, setFilter] = useState('');

  const filtered = (rules || []).filter(r => !filter || r.name.toLowerCase().includes(filter.toLowerCase()));

  const handleCreate = () => {
    createRule.mutate(newRule, {
      onSuccess: () => {
        setShowCreate(false);
        setNewRule({ name: '', description: '', max_executions_per_case: 10, requires_approval: false, reentry_allowed: false, reentry_wait_days: 7 });
      },
    });
  };

  const toggleStatus = (rule: any) => {
    const next = rule.rule_status === 'active' ? 'paused' : 'active';
    updateRule.mutate({ id: rule.id, rule_status: next });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Réguas de Cobrança</h1>
            <p className="text-sm text-muted-foreground mt-1">Configure sequências automatizadas de ações de cobrança</p>
          </div>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-2" />Nova Régua</Button>
        </div>

        <div className="flex gap-3">
          <Input placeholder="Buscar régua..." value={filter} onChange={e => setFilter(e.target.value)} className="max-w-xs" />
        </div>

        {isLoading ? (
          <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">Nenhuma régua encontrada. Crie a primeira.</CardContent></Card>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Etapas</TableHead>
                  <TableHead>Máx. execuções</TableHead>
                  <TableHead>Aprovação</TableHead>
                  <TableHead>Criada em</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map(rule => {
                  const status = (rule as any).rule_status || 'draft';
                  const stepsJson = rule.steps as any[];
                  const stepsCount = Array.isArray(stepsJson) ? stepsJson.length : 0;
                  return (
                    <TableRow key={rule.id}>
                      <TableCell>
                        <div>
                          <span className="font-medium">{rule.name}</span>
                          {(rule as any).description && <p className="text-xs text-muted-foreground truncate max-w-xs">{(rule as any).description}</p>}
                        </div>
                      </TableCell>
                      <TableCell><Badge className={STATUS_COLORS[status]}>{STATUS_LABELS[status] || status}</Badge></TableCell>
                      <TableCell>{stepsCount}</TableCell>
                      <TableCell>{(rule as any).max_executions_per_case || '-'}</TableCell>
                      <TableCell>{(rule as any).requires_approval ? 'Sim' : 'Não'}</TableCell>
                      <TableCell className="text-xs">{format(new Date(rule.created_at), 'dd/MM/yy')}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-1 justify-end">
                          <Button variant="ghost" size="icon" onClick={() => setEditingRule(rule.id)} title="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="icon" onClick={() => toggleStatus(rule)} title={status === 'active' ? 'Pausar' : 'Ativar'}>
                            {status === 'active' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => updateRule.mutate({ id: rule.id, rule_status: 'archived' })} title="Arquivar"><Archive className="h-3.5 w-3.5" /></Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      {/* Create Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nova Régua de Cobrança</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div><Label>Nome</Label><Input value={newRule.name} onChange={e => setNewRule(p => ({ ...p, name: e.target.value }))} placeholder="Nome da régua" /></div>
            <div><Label>Descrição</Label><Textarea value={newRule.description} onChange={e => setNewRule(p => ({ ...p, description: e.target.value }))} placeholder="Descrição operacional" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>Máx. execuções/caso</Label><Input type="number" value={newRule.max_executions_per_case} onChange={e => setNewRule(p => ({ ...p, max_executions_per_case: +e.target.value }))} /></div>
              <div><Label>Espera reentrada (dias)</Label><Input type="number" value={newRule.reentry_wait_days} onChange={e => setNewRule(p => ({ ...p, reentry_wait_days: +e.target.value }))} /></div>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2"><Switch checked={newRule.requires_approval} onCheckedChange={v => setNewRule(p => ({ ...p, requires_approval: v }))} /><Label>Requer aprovação</Label></div>
              <div className="flex items-center gap-2"><Switch checked={newRule.reentry_allowed} onCheckedChange={v => setNewRule(p => ({ ...p, reentry_allowed: v }))} /><Label>Reentrada</Label></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancelar</Button>
            <Button onClick={handleCreate} disabled={!newRule.name || createRule.isPending}>{createRule.isPending ? 'Criando...' : 'Criar Régua'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Rule (Steps) Dialog */}
      {editingRule && <RuleStepsEditor ruleId={editingRule} onClose={() => setEditingRule(null)} />}
    </AppLayout>
  );
}

function RuleStepsEditor({ ruleId, onClose }: { ruleId: string; onClose: () => void }) {
  const { data: steps, isLoading } = useRuleSteps(ruleId);
  const createStep = useCreateRuleStep();
  const deleteStep = useDeleteRuleStep();
  const [newStep, setNewStep] = useState({ step_name: '', channel: 'whatsapp', tone_level: 1, wait_days_after_previous: 3, skip_weekends: true, on_no_response_action: 'next_step', fallback_to_human: false });

  const handleAdd = () => {
    const order = (steps?.length || 0) + 1;
    createStep.mutate({
      rule_id: ruleId,
      step_order: order,
      step_name: newStep.step_name || `Etapa ${order}`,
      channel: newStep.channel as any,
      tone_level: newStep.tone_level,
      wait_days_after_previous: newStep.wait_days_after_previous,
      skip_weekends: newStep.skip_weekends,
      on_no_response_action: newStep.on_no_response_action as any,
      fallback_to_human: newStep.fallback_to_human,
    }, {
      onSuccess: () => setNewStep({ step_name: '', channel: 'whatsapp', tone_level: 1, wait_days_after_previous: 3, skip_weekends: true, on_no_response_action: 'next_step', fallback_to_human: false }),
    });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Etapas da Régua</DialogTitle></DialogHeader>
        {isLoading ? <Skeleton className="h-40 w-full" /> : (
          <div className="space-y-4">
            {(steps || []).length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">Nenhuma etapa. Adicione a primeira abaixo.</p>
            ) : (
              <div className="space-y-2">
                {(steps || []).map((step: any) => {
                  const Icon = CHANNEL_ICONS[step.channel] || MessageSquare;
                  return (
                    <Card key={step.id}>
                      <CardContent className="p-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center">
                              <span className="text-xs font-bold text-primary">{step.step_order}</span>
                            </div>
                            <Icon className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <span className="text-sm font-medium">{step.step_name || `Etapa ${step.step_order}`}</span>
                              <div className="flex gap-2 mt-0.5">
                                <Badge variant="outline" className="text-[10px]">{CHANNEL_LABELS[step.channel]}</Badge>
                                <Badge className={`text-[10px] ${TONE_COLORS[step.tone_level]}`}>Tom {step.tone_level}</Badge>
                                <span className="text-[10px] text-muted-foreground">D+{step.wait_days_after_previous}</span>
                              </div>
                            </div>
                          </div>
                          <Button variant="ghost" size="icon" onClick={() => deleteStep.mutate({ id: step.id, ruleId })} className="h-7 w-7 text-destructive">×</Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
            <Card className="border-dashed">
              <CardContent className="p-4 space-y-3">
                <p className="text-sm font-medium">Adicionar etapa</p>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-xs">Nome</Label><Input value={newStep.step_name} onChange={e => setNewStep(p => ({ ...p, step_name: e.target.value }))} placeholder="Nome da etapa" /></div>
                  <div><Label className="text-xs">Canal</Label>
                    <Select value={newStep.channel} onValueChange={v => setNewStep(p => ({ ...p, channel: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(CHANNEL_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label className="text-xs">Tom (1–4)</Label>
                    <Select value={String(newStep.tone_level)} onValueChange={v => setNewStep(p => ({ ...p, tone_level: +v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[1,2,3,4].map(t => <SelectItem key={t} value={String(t)}>{t} — {TONE_LABELS[t]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label className="text-xs">Espera (dias)</Label><Input type="number" value={newStep.wait_days_after_previous} onChange={e => setNewStep(p => ({ ...p, wait_days_after_previous: +e.target.value }))} /></div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2"><Switch checked={newStep.skip_weekends} onCheckedChange={v => setNewStep(p => ({ ...p, skip_weekends: v }))} /><Label className="text-xs">Pular finais de semana</Label></div>
                  <div className="flex items-center gap-2"><Switch checked={newStep.fallback_to_human} onCheckedChange={v => setNewStep(p => ({ ...p, fallback_to_human: v }))} /><Label className="text-xs">Fallback humano</Label></div>
                </div>
                <Button size="sm" onClick={handleAdd} disabled={createStep.isPending}><Plus className="h-3 w-3 mr-1" />Adicionar</Button>
              </CardContent>
            </Card>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={onClose}>Fechar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
