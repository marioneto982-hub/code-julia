import { Card, CardContent } from '@/components/ui/card';
import { AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/case-pipeline';
import type { CaseRecord, CaseAlert } from '@/hooks/useCaseData';

interface Props {
  caseData: CaseRecord;
  debtsData: any[];
  alerts: CaseAlert[];
}

const contactStatusLabels: Record<string, string> = {
  never_contacted: 'Nunca contatado',
  attempted: 'Tentativa realizada',
  established: 'Contato estabelecido',
  invalid: 'Contato inválido',
};

const negotiationStatusLabels: Record<string, string> = {
  none: 'Sem negociação',
  in_progress: 'Em andamento',
  proposal_sent: 'Proposta enviada',
  accepted: 'Aceita',
  refused: 'Recusada',
};

export function CaseSummary({ caseData, debtsData, alerts }: Props) {
  const originalTotal = debtsData.reduce((s: number, d: any) => s + (d.original_amount || 0), 0);
  const currentTotal = debtsData.reduce((s: number, d: any) => s + (d.total_amount || 0), 0);
  const maxDaysOverdue = Math.max(0, ...debtsData.map((d: any) => d.days_overdue || 0));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider">Valor original</p>
            <p className="text-lg font-bold mt-1">{formatCurrency(originalTotal)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider">Saldo atual</p>
            <p className="text-lg font-bold mt-1">{formatCurrency(currentTotal)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider">Dias em atraso</p>
            <p className="text-lg font-bold mt-1">{maxDaysOverdue}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider">Dívidas</p>
            <p className="text-lg font-bold mt-1">{debtsData.length}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3 text-xs">
        <span className="px-2 py-1 rounded bg-muted">Contato: {contactStatusLabels[caseData.contact_status || 'never_contacted'] || caseData.contact_status}</span>
        <span className="px-2 py-1 rounded bg-muted">Negociação: {negotiationStatusLabels[caseData.negotiation_status || 'none'] || caseData.negotiation_status}</span>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map(a => (
            <div key={a.id} className="flex items-center gap-2 p-2.5 rounded-md bg-amber-50 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-800">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span className="text-xs text-amber-800 dark:text-amber-300">{a.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
