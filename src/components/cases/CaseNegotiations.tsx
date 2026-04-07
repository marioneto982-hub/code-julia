import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Plus } from 'lucide-react';
import { formatCurrency } from '@/lib/case-pipeline';
import { useCreateCaseNegotiation, type CaseNegotiation } from '@/hooks/useCaseData';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
  negotiations: CaseNegotiation[];
  isLoading: boolean;
}

const statusLabels: Record<string, { label: string; cls: string }> = {
  sent: { label: 'Enviada', cls: 'bg-blue-100 text-blue-800' },
  accepted: { label: 'Aceita', cls: 'bg-emerald-100 text-emerald-800' },
  refused: { label: 'Recusada', cls: 'bg-red-100 text-red-800' },
  expired: { label: 'Expirada', cls: 'bg-muted text-muted-foreground' },
};

export function CaseNegotiations({ caseId, tenantId, negotiations, isLoading }: Props) {
  const { user } = useAuth();
  const create = useCreateCaseNegotiation(caseId);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ proposed_value: '', installments: '1', discount_percent: '0', valid_until: '', notes: '' });

  const handleSubmit = async () => {
    const val = parseFloat(form.proposed_value);
    if (!val || val <= 0) { toast.error('Informe o valor proposto'); return; }
    try {
      await create.mutateAsync({
        tenant_id: tenantId,
        proposed_value: val,
        installments: parseInt(form.installments) || 1,
        discount_percent: parseFloat(form.discount_percent) || 0,
        valid_until: form.valid_until || undefined,
        notes: form.notes || undefined,
        created_by: user?.id,
      });
      toast.success('Proposta registrada');
      setOpen(false);
      setForm({ proposed_value: '', installments: '1', discount_percent: '0', valid_until: '', notes: '' });
    } catch { toast.error('Erro ao criar proposta'); }
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Negociações ({negotiations.length})</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Nova proposta
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
          negotiations.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma negociação registrada</p> : (
            <div className="space-y-2">
              {negotiations.map(n => {
                const st = statusLabels[n.status] || { label: n.status, cls: 'bg-muted text-muted-foreground' };
                return (
                  <div key={n.id} className="flex items-center gap-3 p-3 rounded-md border">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-sm font-semibold">{formatCurrency(n.proposed_value)}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {n.installments}x · {n.discount_percent}% desconto
                        {n.valid_until && <> · Válida até {new Date(n.valid_until).toLocaleDateString('pt-BR')}</>}
                      </div>
                      {n.notes && <p className="text-xs text-muted-foreground mt-1">{n.notes}</p>}
                    </div>
                    <span className="text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleDateString('pt-BR')}</span>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nova proposta de negociação</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Valor proposto (R$)</label>
                <Input type="number" step="0.01" value={form.proposed_value} onChange={e => setForm(f => ({ ...f, proposed_value: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium">Parcelas</label>
                <Input type="number" min="1" value={form.installments} onChange={e => setForm(f => ({ ...f, installments: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Desconto (%)</label>
                <Input type="number" step="0.01" min="0" max="100" value={form.discount_percent} onChange={e => setForm(f => ({ ...f, discount_percent: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium">Válida até</label>
                <Input type="date" value={form.valid_until} onChange={e => setForm(f => ({ ...f, valid_until: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Observações</label>
              <Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={create.isPending}>{create.isPending ? 'Salvando...' : 'Registrar proposta'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
