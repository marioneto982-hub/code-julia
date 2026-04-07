import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Plus, AlertTriangle } from 'lucide-react';
import { useCreateCaseTask, useCompleteCaseTask, type CaseTask } from '@/hooks/useCaseData';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
  tasks: CaseTask[];
  isLoading: boolean;
  showForm: boolean;
  onToggleForm: (v: boolean) => void;
}

export function CaseTasks({ caseId, tenantId, tasks, isLoading, showForm, onToggleForm }: Props) {
  const { user } = useAuth();
  const create = useCreateCaseTask(caseId);
  const complete = useCompleteCaseTask();
  const [form, setForm] = useState({ title: '', description: '', due_at: '' });

  const handleSubmit = async () => {
    if (!form.title.trim()) { toast.error('Informe o título'); return; }
    try {
      await create.mutateAsync({
        tenant_id: tenantId,
        title: form.title,
        description: form.description || undefined,
        due_at: form.due_at ? new Date(form.due_at).toISOString() : undefined,
        created_by: user?.id,
      });
      toast.success('Tarefa criada');
      onToggleForm(false);
      setForm({ title: '', description: '', due_at: '' });
    } catch { toast.error('Erro ao criar tarefa'); }
  };

  const handleComplete = async (taskId: string) => {
    try {
      await complete.mutateAsync({ taskId, caseId });
      toast.success('Tarefa concluída');
    } catch { toast.error('Erro ao concluir tarefa'); }
  };

  const openTasks = tasks.filter(t => t.status !== 'done');
  const doneTasks = tasks.filter(t => t.status === 'done');

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Tarefas ({openTasks.length} abertas)</CardTitle>
            <Button size="sm" variant="outline" onClick={() => onToggleForm(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Nova tarefa
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
          tasks.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma tarefa</p> : (
            <div className="space-y-2">
              {openTasks.map(t => {
                const isOverdue = t.due_at && new Date(t.due_at) < new Date() && t.status !== 'done';
                return (
                  <div key={t.id} className={`flex items-start gap-3 p-3 rounded-md border ${isOverdue ? 'border-red-300 bg-red-50/50' : ''}`}>
                    <Checkbox checked={false} onCheckedChange={() => handleComplete(t.id)} className="mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{t.title}</span>
                        {isOverdue && <AlertTriangle className="h-3.5 w-3.5 text-red-500" />}
                      </div>
                      {t.description && <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>}
                      {t.due_at && (
                        <p className={`text-[10px] mt-0.5 ${isOverdue ? 'text-red-600 font-medium' : 'text-muted-foreground'}`}>
                          Prazo: {new Date(t.due_at).toLocaleDateString('pt-BR')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
              {doneTasks.length > 0 && (
                <details className="mt-2">
                  <summary className="text-xs text-muted-foreground cursor-pointer">{doneTasks.length} tarefa(s) concluída(s)</summary>
                  <div className="space-y-1 mt-2">
                    {doneTasks.map(t => (
                      <div key={t.id} className="flex items-center gap-3 p-2 rounded-md opacity-60">
                        <Checkbox checked disabled />
                        <span className="text-sm line-through">{t.title}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showForm} onOpenChange={onToggleForm}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nova tarefa</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium">Título</label>
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium">Descrição</label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} />
            </div>
            <div>
              <label className="text-xs font-medium">Prazo</label>
              <Input type="date" value={form.due_at} onChange={e => setForm(f => ({ ...f, due_at: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onToggleForm(false)}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={create.isPending}>{create.isPending ? 'Criando...' : 'Criar tarefa'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
