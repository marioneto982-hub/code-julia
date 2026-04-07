import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { List } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useCasesList } from '@/hooks/useCaseData';
import { KANBAN_VISIBLE_STAGES, resolveStage, getStageColor, formatCurrency } from '@/lib/case-pipeline';
import { useMemo } from 'react';

export default function CasesKanbanPage() {
  const navigate = useNavigate();
  const { data: cases = [], isLoading } = useCasesList();

  const grouped = useMemo(() => {
    const groups: Record<string, any[]> = {};
    KANBAN_VISIBLE_STAGES.forEach(s => { groups[s.id] = []; });
    cases.forEach(c => {
      const stageId = c.stage || 'imported';
      if (groups[stageId]) groups[stageId].push(c);
      else if (groups['imported']) groups['imported'].push(c);
    });
    return groups;
  }, [cases]);

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Kanban de Casos</h1>
            <p className="text-sm text-muted-foreground mt-1">{cases.length} casos no pipeline</p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/cases" className="gap-1.5"><List className="h-4 w-4" /> Lista</Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="w-72 h-96 shrink-0" />)}
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-4">
            {KANBAN_VISIBLE_STAGES.map(stage => {
              const items = grouped[stage.id] || [];
              const totalValue = items.reduce((s: number, c: any) => s + (c.total_debt || 0), 0);
              return (
                <div key={stage.id} className="w-72 shrink-0">
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${getStageColor(stage.color)}`}>{stage.name}</span>
                    <span className="text-xs text-muted-foreground">{items.length}</span>
                    {totalValue > 0 && <span className="text-[10px] text-muted-foreground ml-auto">{formatCurrency(totalValue)}</span>}
                  </div>
                  <div className="space-y-2 max-h-[calc(100vh-220px)] overflow-y-auto">
                    {items.length === 0 ? (
                      <div className="p-4 text-center text-xs text-muted-foreground border border-dashed rounded-md">Vazio</div>
                    ) : items.map((c: any) => (
                      <Card key={c.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/cases/${c.id}`)}>
                        <CardContent className="p-3">
                          <p className="text-sm font-medium truncate">{c.debtors?.name || 'Devedor'}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{c.debtors?.document_number?.slice(0, 3)}***</p>
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-sm font-bold">{formatCurrency(c.total_debt || 0)}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted">{c.recovery_score ?? 50}</span>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
