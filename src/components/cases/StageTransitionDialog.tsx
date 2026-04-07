import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { resolveStage, getAvailableTransitions, getStageColor } from '@/lib/case-pipeline';
import { useChangeCaseStage } from '@/hooks/useCaseData';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
  currentStage: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function StageTransitionDialog({ caseId, tenantId, currentStage, open, onOpenChange }: Props) {
  const { user } = useAuth();
  const changeStageMut = useChangeCaseStage(caseId);
  const [selected, setSelected] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  const current = resolveStage(currentStage);
  const available = getAvailableTransitions(currentStage);

  const handleConfirm = async () => {
    if (!selected) { toast.error('Selecione um estágio'); return; }
    try {
      await changeStageMut.mutateAsync({
        newStage: selected,
        notes: notes || undefined,
        changedBy: user?.id,
        tenantId,
        oldStage: currentStage,
      });
      toast.success('Estágio alterado');
      onOpenChange(false);
      setSelected(null);
      setNotes('');
    } catch { toast.error('Erro ao alterar estágio'); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar estágio do caso</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="text-xs text-muted-foreground mb-1">Estágio atual</p>
            <span className={`inline-flex px-2.5 py-1 rounded text-xs font-medium ${getStageColor(current.color)}`}>
              {current.name}
            </span>
          </div>

          {available.length === 0 ? (
            <p className="text-sm text-muted-foreground">Este caso está em um estágio final e não pode ser alterado.</p>
          ) : (
            <>
              <div>
                <p className="text-xs font-medium mb-2">Transições disponíveis</p>
                <div className="space-y-1.5">
                  {available.map(s => (
                    <button
                      key={s.id}
                      onClick={() => setSelected(s.id)}
                      className={`w-full flex items-start gap-3 p-3 rounded-md border text-left transition-colors ${
                        selected === s.id ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
                      }`}
                    >
                      <span className={`mt-0.5 px-2 py-0.5 rounded text-[10px] font-medium shrink-0 ${getStageColor(s.color)}`}>{s.name}</span>
                      <span className="text-xs text-muted-foreground">{s.description}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium">Observação (opcional)</label>
                <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} placeholder="Justificativa ou observação da transição..." />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          {available.length > 0 && (
            <Button onClick={handleConfirm} disabled={!selected || changeStageMut.isPending}>
              {changeStageMut.isPending ? 'Alterando...' : 'Confirmar transição'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
