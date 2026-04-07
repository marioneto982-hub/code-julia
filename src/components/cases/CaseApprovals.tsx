import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { CaseApproval } from '@/hooks/useCaseData';

interface Props {
  approvals: CaseApproval[];
  isLoading: boolean;
}

const typeLabels: Record<string, string> = {
  discount_above_limit: 'Desconto acima do limite',
  non_standard_agreement: 'Acordo fora do padrão',
  forced_closure: 'Encerramento forçado',
};

const statusConfig: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Pendente', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Aprovada', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Recusada', cls: 'bg-red-100 text-red-800' },
};

export function CaseApprovals({ approvals, isLoading }: Props) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Aprovações ({approvals.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
        approvals.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma aprovação pendente</p> : (
          <div className="space-y-2">
            {approvals.map(a => {
              const st = statusConfig[a.status] || statusConfig.pending;
              return (
                <div key={a.id} className="flex items-center gap-3 p-3 rounded-md border">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{typeLabels[a.type] || a.type}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                    </div>
                    {a.justification && <p className="text-xs text-muted-foreground mt-0.5">{a.justification}</p>}
                  </div>
                  <span className="text-[10px] text-muted-foreground">{new Date(a.created_at).toLocaleDateString('pt-BR')}</span>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
