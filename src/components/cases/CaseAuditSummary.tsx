import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { CaseStageHistory } from '@/hooks/useCaseData';
import { resolveStage, getStageColor } from '@/lib/case-pipeline';

interface Props {
  history: CaseStageHistory[];
  isLoading: boolean;
}

export function CaseAuditSummary({ history, isLoading }: Props) {
  const recent = history.slice(0, 10);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Auditoria — Histórico de Estágios</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
        recent.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma transição registrada</p> : (
          <div className="space-y-2">
            {recent.map(h => {
              const toStage = resolveStage(h.to_stage);
              const fromStage = h.from_stage ? resolveStage(h.from_stage) : null;
              return (
                <div key={h.id} className="flex items-start gap-3 p-2.5 rounded-md border">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5 text-xs">
                      {fromStage && (
                        <>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${getStageColor(fromStage.color)}`}>{fromStage.name}</span>
                          <span className="text-muted-foreground">→</span>
                        </>
                      )}
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${getStageColor(toStage.color)}`}>{toStage.name}</span>
                    </div>
                    {h.notes && <p className="text-xs text-muted-foreground mt-0.5">{h.notes}</p>}
                    <p className="text-[10px] text-muted-foreground mt-0.5">{new Date(h.created_at).toLocaleString('pt-BR')}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
