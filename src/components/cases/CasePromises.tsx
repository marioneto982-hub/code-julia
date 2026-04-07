import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Plus, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/case-pipeline';
import { useCreateCasePromise, type CasePromise } from '@/hooks/useCaseData';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
  promises: CasePromise[];
  isLoading: boolean;
}

const statusLabels: Record<string, { label: string; cls: string }> = {
  active: { label: 'Ativa', cls: 'bg-amber-100 text-amber-800' },
  fulfilled: { label: 'Cumprida', cls: 'bg-emerald-100 text-emerald-800' },
  broken: { label: 'Quebrada', cls: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelada', cls: 'bg-muted text-muted-foreground' },
};

export function CasePromises({ caseId, tenantId, promises, isLoading }: Props) {
  const { user } = useAuth();
  const create = useCreateCasePromise(caseId);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ promised_value: '', promised_date: '' });

  const handleSubmit = async () => {
    const val = parseFloat(form.promised_value);
    if (!val || !form.promised_date) { toast.error('Preencha valor e data'); return; }
    try {
      await create.mutateAsync({ tenant_id: tenantId, promised_value: val, promised_date: form.promised_date, created_by: user?.id });
      toast.success('Promessa registrada');
      setOpen(false);
      setForm({ promised_value: '', promised_date: '' });
    } catch { toast.error('Erro ao registrar promessa'); }
  };

  const activePromise = promises.find(p => p.status === 'active');
  const daysToExpire = activePromise ? Math.ceil((new Date(activePromise.promised_date).getTime() - Date.now()) / 86400000) : null;

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Promessas de Pagamento ({promises.length})</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Registrar promessa
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {activePromise && daysToExpire !== null && daysToExpire <= 3 && (
            <div className="flex items-center gap-2 p-2.5 rounded-md bg-amber-50 border border-amber-200 mb-3">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span className="text-xs text-amber-800">
                Promessa ativa vence {daysToExpire <= 0 ? 'hoje!' : `em ${daysToExpire} dia${daysToExpire > 1 ? 's' : ''}`}
              </span>
            </div>
          )}
          {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
          promises.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma promessa registrada</p> : (
            <div className="space-y-2">
              {promises.map(p => {
                const st = statusLabels[p.status] || { label: p.status, cls: 'bg-muted text-muted-foreground' };
                return (
                  <div key={p.id} className="flex items-center gap-3 p-3 rounded-md border">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{formatCurrency(p.promised_value)}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">Vencimento: {new Date(p.promised_date).toLocaleDateString('pt-BR')}</p>
                    </div>
                    <span className="text-[10px] text-muted-foreground">{new Date(p.created_at).toLocaleDateString('pt-BR')}</span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar promessa de pagamento</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium">Valor prometido (R$)</label>
              <Input type="number" step="0.01" value={form.promised_value} onChange={e => setForm(f => ({ ...f, promised_value: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs font-medium">Data prometida</label>
              <Input type="date" value={form.promised_date} onChange={e => setForm(f => ({ ...f, promised_date: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={create.isPending}>{create.isPending ? 'Salvando...' : 'Registrar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
