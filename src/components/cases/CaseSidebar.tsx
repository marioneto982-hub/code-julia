import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { resolveStage, getStageColor, type PipelineStage } from '@/lib/case-pipeline';
import type { CaseRecord, CaseStageHistory, CaseAlert } from '@/hooks/useCaseData';
import { ArrowRight, Zap, Clock, AlertTriangle } from 'lucide-react';

interface Props {
  caseData: CaseRecord;
  stageHistory: CaseStageHistory[];
  alerts: CaseAlert[];
  onChangeStage: () => void;
  onRegisterContact: () => void;
  onCreateTask: () => void;
  onAddNote: () => void;
}

export function CaseSidebar({ caseData, stageHistory, alerts, onChangeStage, onRegisterContact, onCreateTask, onAddNote }: Props) {
  const stage = resolveStage(caseData.stage);

  const actionHandlers: Record<string, () => void> = {
    change_stage: onChangeStage,
    register_contact: onRegisterContact,
    create_task: onCreateTask,
    add_note: onAddNote,
  };

  return (
    <div className="space-y-4">
      {/* Next actions */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-500" /> Próximas Ações
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {stage.suggestedActions.length === 0 ? (
            <p className="text-xs text-muted-foreground">Caso encerrado — sem ações sugeridas</p>
          ) : (
            stage.suggestedActions.map((sa, i) => (
              <Button
                key={i}
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2 text-xs"
                onClick={() => actionHandlers[sa.action]?.()}
              >
                <ArrowRight className="h-3 w-3" />
                {sa.label}
              </Button>
            ))
          )}
          {caseData.next_action && (
            <div className="mt-3 p-2.5 rounded-md bg-muted/50">
              <div className="flex items-center gap-1.5 text-xs">
                <Clock className="h-3 w-3 text-muted-foreground" />
                <span className="font-medium">{caseData.next_action}</span>
              </div>
              {caseData.next_action_date && (
                <p className="text-[10px] text-muted-foreground mt-0.5 ml-4.5">
                  {new Date(caseData.next_action_date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Alerts */}
      {alerts.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Alertas ({alerts.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {alerts.map(a => (
              <div key={a.id} className="p-2 rounded-md bg-amber-50 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-800">
                <p className="text-xs text-amber-800 dark:text-amber-300">{a.message}</p>
                <p className="text-[10px] text-amber-600 mt-0.5">{new Date(a.created_at).toLocaleDateString('pt-BR')}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Stage timeline */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Histórico de Estágios</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 mb-3">
            <span className={`px-2 py-1 rounded text-xs font-medium ${getStageColor(stage.color)}`}>{stage.name}</span>
            <span className="text-[10px] text-muted-foreground">Estágio atual</span>
          </div>
          {stageHistory.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem transições anteriores</p>
          ) : (
            <div className="relative border-l-2 border-muted pl-4 space-y-3">
              {stageHistory.slice(0, 8).map(h => {
                const s = resolveStage(h.to_stage);
                return (
                  <div key={h.id} className="relative">
                    <div className="absolute -left-[21px] w-2.5 h-2.5 rounded-full bg-muted border-2 border-background" />
                    <div className="flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${getStageColor(s.color)}`}>{s.name}</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {new Date(h.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
