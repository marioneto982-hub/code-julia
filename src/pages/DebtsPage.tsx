import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Filter, ArrowUpDown } from "lucide-react";
import { mockDebts } from "@/lib/mock-data";

function formatCurrency(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const statusBadge: Record<string, { label: string; cls: string }> = {
  aberta: { label: 'Aberta', cls: 'status-info' },
  em_negociacao: { label: 'Em Negociação', cls: 'status-pending' },
  acordo_firmado: { label: 'Acordo Firmado', cls: 'status-success' },
  paga: { label: 'Paga', cls: 'status-success' },
  prescrita: { label: 'Prescrita', cls: 'status-neutral' },
  judicial: { label: 'Judicial', cls: 'status-danger' },
  cancelada: { label: 'Cancelada', cls: 'status-neutral' },
};

export default function DebtsPage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Dívidas</h1>
            <p className="text-sm text-muted-foreground mt-1">{mockDebts.length} dívidas • Total: {formatCurrency(mockDebts.reduce((s, d) => s + d.totalAmount, 0))}</p>
          </div>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por devedor, referência, credor..." className="pl-9" />
          </div>
          <Button variant="outline" size="icon"><Filter className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon"><ArrowUpDown className="h-4 w-4" /></Button>
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Devedor</th>
                    <th>Credor</th>
                    <th>Referência</th>
                    <th>Valor Original</th>
                    <th>Valor Atualizado</th>
                    <th>Atraso</th>
                    <th>Aging</th>
                    <th>Status</th>
                    <th>Carteira</th>
                  </tr>
                </thead>
                <tbody>
                  {mockDebts.map((d) => {
                    const sb = statusBadge[d.status];
                    return (
                      <tr key={d.id} className="cursor-pointer">
                        <td className="font-medium text-sm">{d.debtorName}</td>
                        <td className="text-sm">{d.creditorName}</td>
                        <td className="text-xs text-muted-foreground font-mono">{d.externalReference}</td>
                        <td className="text-sm">{formatCurrency(d.originalAmount)}</td>
                        <td className="text-sm font-semibold">{formatCurrency(d.totalAmount)}</td>
                        <td className="text-sm">{d.daysOverdue}d</td>
                        <td><Badge variant="outline" className="text-[10px]">{d.agingBucket}</Badge></td>
                        <td><span className={`status-badge ${sb.cls}`}>{sb.label}</span></td>
                        <td className="text-xs text-muted-foreground">{d.portfolioName}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
