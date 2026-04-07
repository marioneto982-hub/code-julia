import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, AlertTriangle, Briefcase } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

type ClientPortfolioRow = {
  id: string;
  name: string;
  store_name: string | null;
  status: string;
};

type AssignmentRow = {
  portfolio_id: string;
  role_in_portfolio: string | null;
  user_id: string;
};

function usePortfolioAssignmentsPage(tenantId: string | null) {
  return useQuery({
    queryKey: ["portfolio-assignments-page", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const [portfoliosRes, casesRes, assignRes] = await Promise.all([
        supabase
          .from("client_portfolios")
          .select("id, name, store_name, status")
          .eq("tenant_id", tenantId!)
          .neq("status", "arquivada")
          .order("name"),
        supabase
          .from("collection_cases")
          .select("portfolio_id")
          .eq("tenant_id", tenantId!)
          .is("deleted_at", null),
        supabase
          .from("portfolio_assignments")
          .select("portfolio_id, role_in_portfolio, user_id")
          .eq("tenant_id", tenantId!)
          .is("removed_at", null),
      ]);

      if (portfoliosRes.error) throw portfoliosRes.error;
      if (casesRes.error) throw casesRes.error;
      if (assignRes.error) throw assignRes.error;

      const portfolios = (portfoliosRes.data ?? []) as ClientPortfolioRow[];
      const caseCounts: Record<string, number> = {};
      for (const row of casesRes.data ?? []) {
        const pid = row.portfolio_id;
        if (pid) caseCounts[pid] = (caseCounts[pid] ?? 0) + 1;
      }

      const assignments = (assignRes.data ?? []) as AssignmentRow[];
      const userIds = [...new Set(assignments.map((a) => a.user_id))];
      const namesByUser: Record<string, string> = {};
      if (userIds.length > 0) {
        const { data: profs, error: profErr } = await supabase
          .from("profiles")
          .select("user_id, full_name")
          .in("user_id", userIds);
        if (profErr) throw profErr;
        for (const p of profs ?? []) {
          namesByUser[p.user_id] = (p.full_name?.trim() || "Sem nome") as string;
        }
      }

      const rolesByPortfolio: Record<string, { supervisors: string[]; operators: string[] }> = {};
      for (const a of assignments) {
        if (!rolesByPortfolio[a.portfolio_id]) {
          rolesByPortfolio[a.portfolio_id] = { supervisors: [], operators: [] };
        }
        const label = namesByUser[a.user_id] ?? "Usuário";
        const role = a.role_in_portfolio ?? "operator";
        if (role === "supervisor") rolesByPortfolio[a.portfolio_id].supervisors.push(label);
        else rolesByPortfolio[a.portfolio_id].operators.push(label);
      }

      return { portfolios, caseCounts, rolesByPortfolio };
    },
  });
}

const statusLabel: Record<string, string> = {
  ativa: "Ativa",
  inativa: "Inativa",
  arquivada: "Arquivada",
};

export default function PortfolioAssignmentsPage() {
  const { tenantId } = useAuth();
  const navigate = useNavigate();
  const q = usePortfolioAssignmentsPage(tenantId);

  const rows = useMemo(() => {
    if (!q.data) return [];
    return q.data.portfolios.map((p) => {
      const r = q.data.rolesByPortfolio[p.id];
      const supervisors = r?.supervisors ?? [];
      const operators = r?.operators ?? [];
      return {
        portfolio: p,
        cases: q.data.caseCounts[p.id] ?? 0,
        supervisorLabel: supervisors.length > 0 ? supervisors.join(", ") : null,
        operators,
      };
    });
  }, [q.data]);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Carteiras e Responsáveis</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Atribuição de supervisores e operadores por carteira
          </p>
        </div>

        {!tenantId && (
          <p className="text-sm text-muted-foreground">Faça login para ver as carteiras do tenant.</p>
        )}

        {q.isLoading && tenantId && (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {q.isError && (
          <p className="text-sm text-destructive">
            {(q.error as Error)?.message ?? "Erro ao carregar carteiras."}
          </p>
        )}

        {q.isSuccess && rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma carteira cadastrada. Crie uma em{" "}
            <button
              type="button"
              className="text-primary underline"
              onClick={() => navigate("/portfolios")}
            >
              Carteiras
            </button>
            .
          </p>
        )}

        <div className="grid gap-4">
          {rows.map(({ portfolio: p, cases, supervisorLabel, operators }) => {
            const hasWarning = !supervisorLabel || operators.length === 0;
            const company = p.store_name?.trim() || "—";
            return (
              <Card key={p.id} className={hasWarning ? "border-status-warning/30" : ""}>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Briefcase className="h-4 w-4 text-muted-foreground shrink-0" />
                        <h3 className="font-semibold text-sm">{p.name}</h3>
                        <Badge variant="outline" className="text-[10px]">
                          {statusLabel[p.status] ?? p.status}
                        </Badge>
                        {hasWarning && (
                          <AlertTriangle className="h-3.5 w-3.5 text-status-warning shrink-0" />
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                        <span>Empresa / loja: {company}</span>
                        <span>{cases} casos</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                            Supervisor
                          </p>
                          {supervisorLabel ? (
                            <Badge variant="outline" className="text-xs whitespace-normal h-auto py-1 text-left">
                              {supervisorLabel}
                            </Badge>
                          ) : (
                            <span className="text-xs text-status-warning">Não atribuído</span>
                          )}
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">
                            Operadores
                          </p>
                          {operators.length > 0 ? (
                            <div className="flex gap-1 flex-wrap">
                              {operators.map((op, i) => (
                                <Badge key={`${p.id}-op-${i}`} variant="secondary" className="text-[10px]">
                                  {op}
                                </Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-status-warning">Nenhum operador</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 shrink-0"
                      onClick={() => navigate(`/portfolios/${p.id}`)}
                    >
                      <Users className="h-3.5 w-3.5" /> Gerenciar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}
