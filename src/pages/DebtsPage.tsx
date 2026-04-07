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
import { useAuth } from "@/contexts/AuthContext";

function formatCurrency(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * Status operacionais (listagem /debts): exclui baixas, arquivamento e prescritas.
 * Fora da operação: cancelada, paga, prescrita; deleted_at preenchido; carteira arquivada.
 */
const NON_OPERATIONAL_STATUS_FILTER = "(cancelada,paga,prescrita)" as const;

const statusBadge: Record<string, { label: string; cls: string }> = {
  aberta: { label: "Aberta", cls: "status-info" },
  em_negociacao: { label: "Em Negociação", cls: "status-pending" },
  acordo_firmado: { label: "Acordo Firmado", cls: "status-success" },
  paga: { label: "Paga", cls: "status-success" },
  prescrita: { label: "Prescrita", cls: "status-neutral" },
  judicial: { label: "Judicial", cls: "status-danger" },
  cancelada: { label: "Cancelada", cls: "status-neutral" },
};

type DebtRow = {
  id: string;
  external_reference: string | null;
  original_amount: number;
  total_amount: number;
  days_overdue: number | null;
  aging_bucket: string | null;
  status: string | null;
  creditor_name: string | null;
  debtor: { name: string | null } | null;
  portfolio: { name: string | null; status: string | null } | null;
};

type DebtsQueryResult = {
  rows: DebtRow[];
  totalCount: number;
  totalAmount: number;
};

export default function DebtsPage() {
  const [search, setSearch] = useState("");
  const { tenantId, isLoading: authLoading } = useAuth();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["debts", "operational", tenantId, search],
    queryFn: async (): Promise<DebtsQueryResult> => {
      if (!tenantId) {
        return { rows: [], totalCount: 0, totalAmount: 0 };
      }

      const { data: activePortfolios, error: apErr } = await supabase
        .from("client_portfolios")
        .select("id")
        .eq("tenant_id", tenantId)
        .neq("status", "arquivada");

      if (apErr) throw apErr;

      const activePortfolioIds = (activePortfolios ?? []).map((p) => p.id);
      const portfolioOr =
        activePortfolioIds.length > 0
          ? `portfolio_id.is.null,portfolio_id.in.(${activePortfolioIds.join(",")})`
          : "portfolio_id.is.null";

      const qSearch = search.trim();
      const searchOr =
        qSearch.length > 0
          ? `creditor_name.ilike.%${qSearch}%,external_reference.ilike.%${qSearch}%`
          : null;

      const baseSelect = (
        sel: string,
        opts?: { count: "exact"; head: boolean },
      ) => {
        let q = supabase.from("debts").select(sel, opts);
        q = q
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .not("status", "in", NON_OPERATIONAL_STATUS_FILTER)
          .or(portfolioOr);
        if (searchOr) q = q.or(searchOr);
        return q;
      };

      const listSelect = `
          id,
          external_reference,
          original_amount,
          total_amount,
          days_overdue,
          aging_bucket,
          status,
          creditor_name,
          debtor:debtors(name),
          portfolio:client_portfolios(name, status)
        `;

      const [listRes, countRes, sumRes] = await Promise.all([
        baseSelect(listSelect).order("created_at", { ascending: false }).limit(100),
        baseSelect("*", { count: "exact", head: true }),
        baseSelect("total_amount.sum()"),
      ]);

      if (listRes.error) throw listRes.error;
      if (countRes.error) throw countRes.error;
      if (sumRes.error) throw sumRes.error;

      const sumRow = (sumRes.data?.[0] ?? null) as Record<string, string | number | null> | null;
      const sumVal =
        sumRow && typeof sumRow === "object"
          ? (sumRow.sum ?? sumRow["total_amount.sum"] ?? Object.values(sumRow)[0])
          : null;
      const totalAmount = Number(sumVal ?? 0);

      return {
        rows: (listRes.data ?? []) as DebtRow[],
        totalCount: countRes.count ?? 0,
        totalAmount: Number.isFinite(totalAmount) ? totalAmount : 0,
      };
    },
    enabled: Boolean(tenantId),
  });

  const debts = data?.rows;
  const totalCount = data?.totalCount ?? 0;
  const totalAmount = data?.totalAmount ?? 0;

  if (authLoading) {
    return (
      <AppLayout>
        <div className="p-6">
          <LoadingState rows={8} />
        </div>
      </AppLayout>
    );
  }

  if (!tenantId) {
    return (
      <AppLayout>
        <div className="p-6">
          <EmptyState
            title="Escritório não identificado"
            description="Não foi possível carregar o tenant deste usuário."
          />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Dívidas</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isLoading
                ? "Carregando..."
                : `${totalCount} dívidas operacionais`}
              {!isLoading && totalCount > 0
                ? ` • Total atualizado: ${formatCurrency(totalAmount)}`
                : ""}
              {!isLoading && totalCount > 0 && (debts?.length ?? 0) < totalCount
                ? ` (mostrando ${debts?.length ?? 0} mais recentes)`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por credor, referência..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button variant="outline" size="icon">
            <Filter className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon">
            <ArrowUpDown className="h-4 w-4" />
          </Button>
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
            title="Nenhuma dívida operacional"
            description={
              search
                ? "Tente alterar os filtros de busca."
                : "Importe uma carteira ou aguarde novas dívidas ativas."
            }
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
                      const status = d.status ?? "aberta";
                      const sb = statusBadge[status] ?? { label: status, cls: "status-neutral" };
                      const debtorName = d.debtor?.name ?? "—";
                      const walletName = d.portfolio?.name?.trim() || "—";
                      return (
                        <tr key={d.id} className="cursor-pointer">
                          <td className="font-medium text-sm">{debtorName}</td>
                          <td className="text-sm">{d.creditor_name ?? "—"}</td>
                          <td className="text-xs text-muted-foreground font-mono">
                            {d.external_reference ?? "—"}
                          </td>
                          <td className="text-sm">{formatCurrency(Number(d.original_amount ?? 0))}</td>
                          <td className="text-sm font-semibold">
                            {formatCurrency(Number(d.total_amount ?? 0))}
                          </td>
                          <td className="text-sm">{d.days_overdue ?? 0}d</td>
                          <td>
                            <Badge variant="outline" className="text-[10px]">
                              {d.aging_bucket ?? "—"}
                            </Badge>
                          </td>
                          <td>
                            <span className={`status-badge ${sb.cls}`}>{sb.label}</span>
                          </td>
                          <td className="text-xs text-muted-foreground">{walletName}</td>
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
