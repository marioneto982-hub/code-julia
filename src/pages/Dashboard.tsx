import { TrendingUp, TrendingDown, Briefcase, ClipboardCheck, MessageSquare, Bot, HandCoins, FileCheck, AlertTriangle, Users, BarChart3, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AppLayout } from "@/components/layout/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ActiveAIConversations } from "@/components/dashboard/ActiveAIConversations";
import { JuliaHealthCard } from "@/components/dashboard/JuliaHealthCard";
import { DashboardKpiCards } from "@/components/dashboard/DashboardKpiCards";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  useExecutiveSummary,
  useRecoveryFunnel,
  useAgingAnalysis,
  useWalletProductivity,
  useRecentCases,
  formatCurrency,
  STAGE_LABELS,
  STAGE_COLORS,
  type ExecutiveSummary,
  type FunnelItem,
  type AgingItem,
  type WalletItem,
  type RecentCase,
} from "@/hooks/useDashboardMetrics";

type ExecutivePortfolioCard = {
  portfolio_id: string;
  portfolio_name: string;
  valor_principal: number;
  valor_com_juros: number;
  qtd_devedores: number;
  contratos_fechados: number;
  clientes_ia_negociados: number;
  clientes_operador_fechados: number;
};

function MetricSkeleton() {
  return (
    <div className="metric-card animate-pulse">
      <div className="h-3 w-20 bg-muted rounded mb-3" />
      <div className="h-6 w-28 bg-muted rounded mb-2" />
      <div className="h-3 w-16 bg-muted rounded" />
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
      <BarChart3 className="h-8 w-8 mb-3 opacity-30" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-destructive">
      <AlertTriangle className="h-6 w-6 mb-2 opacity-60" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { tenantId } = useAuth();

  const { data: summary, isLoading: loadingSummary, error: errorSummary } = useExecutiveSummary();
  const { data: funnel, isLoading: loadingFunnel, error: errorFunnel } = useRecoveryFunnel();
  const { data: aging, isLoading: loadingAging, error: errorAging } = useAgingAnalysis();
  const { data: wallets, isLoading: loadingWallets, error: errorWallets } = useWalletProductivity();
  const { data: cases, isLoading: loadingCases, error: errorCases } = useRecentCases();

  const {
    data: portfolioCards = [],
    isLoading: loadingPortfolioCards,
    error: errorPortfolioCards,
  } = useQuery<ExecutivePortfolioCard[]>({
    queryKey: ["executive-portfolio-cards", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("list_executive_portfolio_cards", {
        p_tenant_id: tenantId,
      });
      if (error) throw error;
      const rows = (data ?? []) as Record<string, unknown>[];
      return rows.map((row) => ({
        portfolio_id: String(row.portfolio_id),
        portfolio_name: String(row.portfolio_name ?? ""),
        valor_principal: Number(row.valor_principal ?? 0),
        valor_com_juros: Number(row.valor_com_juros ?? 0),
        qtd_devedores: Number(row.qtd_devedores ?? 0),
        contratos_fechados: Number(row.contratos_fechados ?? 0),
        clientes_ia_negociados: Number(row.clientes_ia_negociados ?? 0),
        clientes_operador_fechados: Number(row.clientes_operador_fechados ?? 0),
      }));
    },
    refetchInterval: 5 * 60_000,
  });

  const m = summary as ExecutiveSummary | undefined;
  const recoveryRate = m && m.total_portfolio_value > 0
    ? ((m.total_recovered / m.total_portfolio_value) * 100).toFixed(1)
    : '0.0';

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Dashboard Executivo</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Visão consolidada da operação de recuperação</p>
          </div>
          <div className="flex items-center gap-2 text-2xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            Atualiza a cada 5 min
          </div>
        </div>

        {/* KPI Cards */}
        {loadingSummary ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => <MetricSkeleton key={i} />)}
          </div>
        ) : errorSummary ? (
          <ErrorState message="Erro ao carregar métricas" />
        ) : m ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/cases')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Carteira Total</p>
                <p className="text-2xl font-semibold tracking-tight">{formatCurrency(m.total_portfolio_value)}</p>
                <p className="text-sm text-muted-foreground mt-1">{m.active_cases} casos ativos</p>
              </CardContent>
            </Card>

            <Card className="metric-card cursor-pointer" onClick={() => navigate('/cases?stage=acordo')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Recuperado</p>
                <p className="text-2xl font-semibold tracking-tight text-[hsl(var(--color-success-700))]">{formatCurrency(m.total_recovered)}</p>
                <p className="text-sm text-muted-foreground mt-1">Taxa: {recoveryRate}%</p>
              </CardContent>
            </Card>

            <Card className="metric-card cursor-pointer" onClick={() => navigate('/approvals')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Aprovações Pendentes</p>
                <p className="text-2xl font-semibold tracking-tight text-[hsl(var(--color-warning-700))]">{m.pending_approvals}</p>
                <p className="text-sm text-muted-foreground mt-1">Ação necessária</p>
              </CardContent>
            </Card>

            <Card className="metric-card">
              <CardContent className="p-0">
                <p className="section-label mb-2">Contatos Hoje</p>
                <p className="text-2xl font-semibold tracking-tight">{m.today_contacts}</p>
              </CardContent>
            </Card>

            <Card className="metric-card cursor-pointer" onClick={() => navigate('/cases?promise=active')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Promessas Ativas</p>
                <p className="text-2xl font-semibold tracking-tight">{m.active_promises}</p>
                <p className="text-sm text-muted-foreground mt-1">{formatCurrency(m.active_promises_value)}</p>
              </CardContent>
            </Card>

            <Card className="metric-card cursor-pointer" onClick={() => navigate('/cases?promise=broken')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Promessas Vencidas</p>
                <p className="text-2xl font-semibold tracking-tight text-[hsl(var(--color-danger-700))]">{m.broken_promises}</p>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* Agreements Row */}
        {m && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/agreements?status=active')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Acordos Ativos</p>
                <p className="text-xl font-semibold">{m.active_agreements}</p>
                <p className="text-sm text-muted-foreground mt-1">{formatCurrency(m.active_agreements_value)}</p>
              </CardContent>
            </Card>
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/agreements?status=broken')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Acordos Quebrados</p>
                <p className="text-xl font-semibold text-[hsl(var(--color-danger-700))]">{m.broken_agreements}</p>
              </CardContent>
            </Card>
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/agreements?status=completed')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Acordos Concluídos</p>
                <p className="text-xl font-semibold text-[hsl(var(--color-success-700))]">{m.completed_agreements}</p>
              </CardContent>
            </Card>
            <Card className="metric-card">
              <CardContent className="p-0">
                <p className="section-label mb-2">Taxa Recuperação</p>
                <p className="text-xl font-semibold">{recoveryRate}%</p>
                <div className="h-1.5 bg-secondary rounded-full mt-3">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      parseFloat(recoveryRate) > 30 ? 'bg-[hsl(var(--color-success-500))]' :
                      parseFloat(recoveryRate) > 15 ? 'bg-[hsl(var(--color-warning-500))]' :
                      'bg-[hsl(var(--color-danger-500))]'
                    }`}
                    style={{ width: `${Math.min(parseFloat(recoveryRate), 100)}%` }}
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Extra KPI Row ── */}
        <DashboardKpiCards />

        {/* ── Carteiras (client_portfolios): principal, juros, devedores, fechamentos ── */}
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-medium text-foreground">Por carteira / loja</h2>
            <p className="text-2xs text-muted-foreground mt-0.5">
              Valores das dívidas ativas; fechamentos e IA a partir de casos e sessões reais no banco.
            </p>
          </div>
          {loadingPortfolioCards ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-52 w-full rounded-lg" />
              ))}
            </div>
          ) : errorPortfolioCards ? (
            <ErrorState message="Erro ao carregar métricas por carteira" />
          ) : portfolioCards.length === 0 ? (
            <EmptyState message="Nenhuma carteira ativa" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {portfolioCards.map((row) => (
                <Card
                  key={row.portfolio_id}
                  className="metric-card cursor-pointer transition-shadow hover:shadow-md"
                  onClick={() => navigate(`/portfolios/${row.portfolio_id}`)}
                >
                  <CardContent className="p-4 space-y-3">
                    <p className="font-semibold text-sm leading-tight">{row.portfolio_name}</p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <div>
                        <p className="text-muted-foreground">Principal</p>
                        <p className="font-mono tabular-nums font-semibold text-sm">
                          {formatCurrency(row.valor_principal)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Com juros</p>
                        <p className="font-mono tabular-nums font-semibold text-sm text-[hsl(var(--color-warning-700))]">
                          {formatCurrency(row.valor_com_juros)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Devedores</p>
                        <p className="tabular-nums font-medium">{row.qtd_devedores.toLocaleString("pt-BR")}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Contratos fechados</p>
                        <p className="tabular-nums font-medium">{row.contratos_fechados.toLocaleString("pt-BR")}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Clientes com IA</p>
                        <p className="tabular-nums font-medium">{row.clientes_ia_negociados.toLocaleString("pt-BR")}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Fechados (operador)</p>
                        <p className="tabular-nums font-medium">{row.clientes_operador_fechados.toLocaleString("pt-BR")}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* AI Conversations Card */}
        <ActiveAIConversations />

        {/* Julia Health Card */}
        <JuliaHealthCard />

        <div className="grid lg:grid-cols-2 gap-4">
          {/* Recovery Funnel */}
          <Card>
            <CardHeader className="pb-2 px-5 pt-5">
              <CardTitle className="text-md font-medium">Funil de Cobrança</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              {loadingFunnel ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : errorFunnel ? (
                <ErrorState message="Erro ao carregar funil" />
              ) : !funnel || (funnel as FunnelItem[]).length === 0 ? (
                <EmptyState message="Nenhum caso no pipeline" />
              ) : (
                <div className="space-y-2">
                  {(funnel as FunnelItem[]).map((item) => {
                    const maxVal = Math.max(...(funnel as FunnelItem[]).map(f => f.total_value));
                    const pct = maxVal > 0 ? (item.total_value / maxVal) * 100 : 0;
                    return (
                      <div
                        key={item.stage}
                        className="flex items-center gap-3 cursor-pointer hover:bg-secondary rounded-md p-2 -mx-2 transition-colors duration-[120ms]"
                        onClick={() => navigate(`/cases?stage=${item.stage}`)}
                      >
                        <div className={`h-2 w-2 rounded-full shrink-0 ${STAGE_COLORS[item.stage] || 'bg-muted-foreground'}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between text-sm">
                            <span className="font-medium">{STAGE_LABELS[item.stage] || item.stage}</span>
                            <span className="text-muted-foreground tabular-nums">{item.case_count}</span>
                          </div>
                          <div className="h-1 bg-secondary rounded-full mt-1.5">
                            <div
                              className={`h-full rounded-full ${STAGE_COLORS[item.stage] || 'bg-muted-foreground'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="text-2xs text-muted-foreground mt-1 font-mono tabular-nums">{formatCurrency(item.total_value)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Aging Analysis */}
          <Card>
            <CardHeader className="pb-2 px-5 pt-5">
              <CardTitle className="text-md font-medium">Aging da Carteira</CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              {loadingAging ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : errorAging ? (
                <ErrorState message="Erro ao carregar aging" />
              ) : !aging || (aging as AgingItem[]).length === 0 ? (
                <EmptyState message="Sem dados de aging" />
              ) : (
                <div className="space-y-2">
                  {(aging as AgingItem[]).map((item) => {
                    const maxVal = Math.max(...(aging as AgingItem[]).map(a => a.total_value));
                    const pct = maxVal > 0 ? (item.total_value / maxVal) * 100 : 0;
                    const isHigh = item.bucket === '360+' || item.bucket === '181-360';
                    return (
                      <div key={item.bucket} className="flex items-center gap-3 cursor-pointer hover:bg-secondary rounded-md p-2 -mx-2 transition-colors duration-[120ms]">
                        <span className={`text-2xs font-mono w-14 text-right shrink-0 tabular-nums ${isHigh ? 'text-[hsl(var(--color-danger-700))] font-medium' : 'text-muted-foreground'}`}>
                          {item.bucket}d
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="h-4 bg-secondary rounded">
                            <div
                              className={`h-full rounded transition-all duration-300 ${isHigh ? 'bg-[hsl(var(--color-danger-400))]' : 'bg-[hsl(var(--color-info-500))]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <div className="text-right shrink-0 w-28">
                          <p className="text-sm font-medium tabular-nums">{item.case_count} casos</p>
                          <p className="text-2xs text-muted-foreground font-mono tabular-nums">{formatCurrency(item.total_value)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Wallet Productivity */}
        <Card className="overflow-hidden">
          <CardHeader className="pb-0 px-5 pt-5">
            <CardTitle className="text-md font-medium">Produtividade por Carteira</CardTitle>
          </CardHeader>
          <CardContent className="p-0 mt-4">
            {loadingWallets ? (
              <div className="p-6"><Skeleton className="h-24 w-full" /></div>
            ) : errorWallets ? (
              <ErrorState message="Erro ao carregar carteiras" />
            ) : !wallets || (wallets as WalletItem[]).length === 0 ? (
              <EmptyState message="Nenhuma carteira encontrada" />
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Carteira</th>
                      <th>Casos Ativos</th>
                      <th className="text-right">Valor Total</th>
                      <th className="text-right">Recuperado</th>
                      <th>Taxa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(wallets as WalletItem[]).map((w) => {
                      const rate = w.total_value > 0 ? ((w.recovered_value / w.total_value) * 100) : 0;
                      return (
                        <tr key={w.id} className="cursor-pointer" onClick={() => navigate(`/cases?portfolio=${w.id}`)}>
                          <td className="font-medium">{w.name}</td>
                          <td className="tabular-nums">{w.active_cases}</td>
                          <td className="text-right font-mono tabular-nums">{formatCurrency(w.total_value)}</td>
                          <td className="text-right font-mono tabular-nums text-[hsl(var(--color-success-700))]">{formatCurrency(w.recovered_value)}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-16 bg-secondary rounded-full">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${rate > 30 ? 'bg-[hsl(var(--color-success-500))]' : rate > 15 ? 'bg-[hsl(var(--color-warning-500))]' : 'bg-[hsl(var(--color-danger-500))]'}`}
                                  style={{ width: `${Math.min(rate, 100)}%` }}
                                />
                              </div>
                              <span className="text-2xs text-muted-foreground tabular-nums">{rate.toFixed(1)}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Active Cases Table */}
        <Card className="overflow-hidden">
          <CardHeader className="pb-0 px-5 pt-5">
            <CardTitle className="text-md font-medium">Casos Ativos — Visão Operacional</CardTitle>
          </CardHeader>
          <CardContent className="p-0 mt-4">
            {loadingCases ? (
              <div className="p-6"><Skeleton className="h-32 w-full" /></div>
            ) : errorCases ? (
              <ErrorState message="Erro ao carregar casos" />
            ) : !cases || (cases as RecentCase[]).length === 0 ? (
              <EmptyState message="Nenhum caso ativo" />
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Devedor</th>
                      <th className="text-right">Valor Total</th>
                      <th className="text-center">Dívidas</th>
                      <th>Estágio</th>
                      <th>Próxima Ação</th>
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(cases as RecentCase[]).map((c) => (
                      <tr key={c.id} className="cursor-pointer" onClick={() => navigate(`/cases/${c.id}`)}>
                        <td>
                          <div>
                            <p className="font-medium">{c.debtor_name}</p>
                            <p className="text-2xs text-muted-foreground font-mono">{c.debtor_document}</p>
                          </div>
                        </td>
                        <td className="text-right font-mono tabular-nums font-medium">{formatCurrency(c.total_debt)}</td>
                        <td className="text-center tabular-nums">{c.debt_count}</td>
                        <td>
                          <span className={`status-badge ${getStageClass(c.stage)}`}>
                            {STAGE_LABELS[c.stage] || c.stage}
                          </span>
                        </td>
                        <td>
                          <div>
                            <p>{c.next_action || '—'}</p>
                            {c.next_action_date && (
                              <p className="text-2xs text-muted-foreground">
                                {new Date(c.next_action_date).toLocaleDateString('pt-BR')}
                              </p>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-12 bg-secondary rounded-full">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${c.contact_score > 70 ? 'bg-[hsl(var(--color-success-500))]' : c.contact_score > 40 ? 'bg-[hsl(var(--color-warning-500))]' : 'bg-[hsl(var(--color-danger-500))]'}`}
                                style={{ width: `${c.contact_score}%` }}
                              />
                            </div>
                            <span className="text-2xs text-muted-foreground tabular-nums">{c.contact_score}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

function getStageClass(stage: string): string {
  const map: Record<string, string> = {
    novo: 'status-info',
    contato_inicial: 'status-info',
    em_negociacao: 'status-pending',
    proposta_enviada: 'status-warning',
    acordo: 'status-success',
    pagamento: 'status-success',
    inadimplente: 'status-danger',
    encerrado: 'status-neutral',
    juridico: 'status-danger',
  };
  return map[stage] || 'status-neutral';
}
