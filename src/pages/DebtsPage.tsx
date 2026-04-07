import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Filter, ArrowUpDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { useState } from "react";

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
  const [search, setSearch] = useState("");

  const { data: debts, isLoading, error, refetch } = useQuery({
    queryKey: ['debts', search],
    queryFn: async () => {
      let query = supabase
        .from('debts')
        .select(`
          id,
          external_reference,
          original_amount,
          total_amount,
          days_overdue,
          aging_bucket,
          status,
          creditor_name,
          portfolio_name,
          debtor:debtors(full_name)
        `)
        .order('created_at', { ascending: false })
        .limit(100);

      if (search.trim()) {
        query = query.or(`creditor_name.ilike.%${search}%,external_reference.ilike.%${search}%,portfolio_name.ilike.%${search}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Dívidas</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isLoading ? 'Carregando...' : `${debts?.length ?? 0} dívidas`}
              {debts?.length ? ` • Total: ${formatCurrency(debts.reduce((s, d) => s + (d.total_amount ?? 0), 0))}` : ''}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por credor, referência, carteira..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button variant="outline" size="icon"><Filter className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon"><ArrowUpDown className="h-4 w-4" /></Button>
        </div>

        {isLoading && <LoadingState rows={8} />}

        {error && (
          <ErrorState
            message="Não foi possível carregar as dívidas. Verifique sua conexão."
            onRetry={() => refetch()}
          />
        )}

        {!isLoading && !error && (!debts || debts.length === 0) && (
          <EmptyState
            title="Nenhuma dívida encontrada"
            description={search ? "Tente alterar os filtros de busca." : "Importe uma carteira para começar."}
          />
        )}

        {!isLoading && !error && debts && debts.length > 0 && (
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
                    {debts.map((d) => {
                      const status = d.status ?? 'aberta';
                      const sb = statusBadge[status] ?? { label: status, cls: 'status-neutral' };
                      const debtorName = (d.debtor as any)?.full_name ?? '—';
                      return (
                        <tr key={d.id} className="cursor-pointer">
                          <td className="font-medium text-sm">{debtorName}</td>
                          <td className="text-sm">{d.creditor_name ?? '—'}</td>
                          <td className="text-xs text-muted-foreground font-mono">{d.external_reference ?? '—'}</td>
                          <td className="text-sm">{formatCurrency(d.original_amount ?? 0)}</td>
                          <td className="text-sm font-semibold">{formatCurrency(d.total_amount ?? 0)}</td>
                          <td className="text-sm">{d.days_overdue ?? 0}d</td>
                          <td><Badge variant="outline" className="text-[10px]">{d.aging_bucket ?? '—'}</Badge></td>
                          <td><span className={`status-badge ${sb.cls}`}>{sb.label}</span></td>
                          <td className="text-xs text-muted-foreground">{d.portfolio_name ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
