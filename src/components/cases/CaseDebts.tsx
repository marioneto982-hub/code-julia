import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Banknote } from 'lucide-react';
import { formatCurrency } from '@/lib/case-pipeline';

interface Props {
  debts: any[];
  isLoading: boolean;
}

const statusLabels: Record<string, { label: string; cls: string }> = {
  aberta: { label: 'Aberta', cls: 'bg-red-100 text-red-800' },
  em_negociacao: { label: 'Negociando', cls: 'bg-purple-100 text-purple-800' },
  acordo_firmado: { label: 'Acordo', cls: 'bg-blue-100 text-blue-800' },
  paga: { label: 'Paga', cls: 'bg-emerald-100 text-emerald-800' },
  prescrita: { label: 'Prescrita', cls: 'bg-muted text-muted-foreground' },
  judicial: { label: 'Judicial', cls: 'bg-red-100 text-red-800' },
  cancelada: { label: 'Cancelada', cls: 'bg-muted text-muted-foreground' },
};

export function CaseDebts({ debts, isLoading }: Props) {
  const totalOriginal = debts.reduce((s, d) => s + (d.original_amount || 0), 0);
  const totalCurrent = debts.reduce((s, d) => s + (d.total_amount || 0), 0);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <Banknote className="h-4 w-4" /> Dívidas ({debts.length})
          </CardTitle>
          <div className="text-xs text-muted-foreground">
            Original: {formatCurrency(totalOriginal)} | Atual: {formatCurrency(totalCurrent)}
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Carregando dívidas...</div>
        ) : debts.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Nenhuma dívida vinculada</div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Referência</TableHead>
                <TableHead className="text-xs">Credor</TableHead>
                <TableHead className="text-xs">Vencimento</TableHead>
                <TableHead className="text-xs text-right">Valor original</TableHead>
                <TableHead className="text-xs text-right">Saldo atual</TableHead>
                <TableHead className="text-xs">Atraso</TableHead>
                <TableHead className="text-xs">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {debts.map((d: any) => {
                const st = statusLabels[d.status] || { label: d.status, cls: 'bg-muted text-muted-foreground' };
                return (
                  <TableRow key={d.id}>
                    <TableCell className="text-xs font-mono">{d.external_reference || d.id.slice(0, 8)}</TableCell>
                    <TableCell className="text-xs">{d.creditor_name || '—'}</TableCell>
                    <TableCell className="text-xs">{d.due_date ? new Date(d.due_date).toLocaleDateString('pt-BR') : '—'}</TableCell>
                    <TableCell className="text-xs text-right">{formatCurrency(d.original_amount || 0)}</TableCell>
                    <TableCell className="text-xs text-right font-semibold">{formatCurrency(d.total_amount || 0)}</TableCell>
                    <TableCell className="text-xs">{d.days_overdue || 0} dias</TableCell>
                    <TableCell><span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${st.cls}`}>{st.label}</span></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
