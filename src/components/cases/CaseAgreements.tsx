import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { formatCurrency } from '@/lib/case-pipeline';
import { useCaseInstallments, type CaseAgreement } from '@/hooks/useCaseData';

interface Props {
  agreements: CaseAgreement[];
  isLoading: boolean;
}

const statusLabels: Record<string, { label: string; cls: string }> = {
  active: { label: 'Ativo', cls: 'bg-emerald-100 text-emerald-800' },
  completed: { label: 'Quitado', cls: 'bg-blue-100 text-blue-800' },
  broken: { label: 'Quebrado', cls: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelado', cls: 'bg-muted text-muted-foreground' },
};

const installmentStatusLabels: Record<string, { label: string; cls: string }> = {
  open: { label: 'Aberta', cls: 'bg-blue-100 text-blue-800' },
  paid: { label: 'Paga', cls: 'bg-emerald-100 text-emerald-800' },
  overdue: { label: 'Atrasada', cls: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelada', cls: 'bg-muted text-muted-foreground' },
};

function AgreementCard({ agreement }: { agreement: CaseAgreement }) {
  const { data: installments = [], isLoading } = useCaseInstallments(agreement.id);
  const st = statusLabels[agreement.status] || statusLabels.active;
  const paidCount = installments.filter((i: any) => i.status === 'paid').length;
  const progress = agreement.installments > 0 ? (paidCount / agreement.installments) * 100 : 0;

  return (
    <div className="border rounded-md p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{formatCurrency(agreement.total_value)}</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {agreement.installments}x de {formatCurrency(agreement.installment_value)}
            {agreement.signed_at && <> · Assinado: {new Date(agreement.signed_at).toLocaleDateString('pt-BR')}</>}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs font-medium">{paidCount}/{agreement.installments} pagas</p>
          <Progress value={progress} className="w-24 h-2 mt-1" />
        </div>
      </div>

      {!isLoading && installments.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs">Nº</TableHead>
              <TableHead className="text-xs">Valor</TableHead>
              <TableHead className="text-xs">Vencimento</TableHead>
              <TableHead className="text-xs">Pagamento</TableHead>
              <TableHead className="text-xs">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {installments.map((inst: any) => {
              const ist = installmentStatusLabels[inst.status] || installmentStatusLabels.open;
              return (
                <TableRow key={inst.id}>
                  <TableCell className="text-xs">{inst.number}</TableCell>
                  <TableCell className="text-xs">{formatCurrency(inst.value)}</TableCell>
                  <TableCell className="text-xs">{new Date(inst.due_date).toLocaleDateString('pt-BR')}</TableCell>
                  <TableCell className="text-xs">{inst.paid_at ? new Date(inst.paid_at).toLocaleDateString('pt-BR') : '—'}</TableCell>
                  <TableCell><span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${ist.cls}`}>{ist.label}</span></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export function CaseAgreements({ agreements, isLoading }: Props) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Acordos e Parcelas ({agreements.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
        agreements.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum acordo registrado</p> : (
          <div className="space-y-3">
            {agreements.map(a => <AgreementCard key={a.id} agreement={a} />)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
