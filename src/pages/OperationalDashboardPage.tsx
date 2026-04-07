import { useState } from "react";
import { AlertTriangle, CheckCircle, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AppLayout } from "@/components/layout/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useNavigate } from "react-router-dom";
import { ChargeManagementSection } from "@/components/operational/ChargeManagementSection";
import { AIControlTab } from "@/components/dashboard/AIControlTab";
import {
  useOperationalAlerts,
  usePromisesDueToday,
  useBoletosDueToday,
  useRecentCases,
  formatCurrency,
  STAGE_LABELS,
  type OperationalAlerts,
  type PromiseDueToday,
  type BoletoDueToday,
  type RecentCase,
} from "@/hooks/useDashboardMetrics";

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
      <CheckCircle className="h-8 w-8 mb-2 opacity-30" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-6 text-destructive">
      <AlertTriangle className="h-5 w-5 mb-1 opacity-60" />
      <p className="text-sm">{message}</p>
    </div>
  );
}

/** Só monta na aba Visão geral — evita RPCs do dashboard-metrics na Gestão de Cobranças. */
function OperationalOverviewTab() {
  const navigate = useNavigate();
  const { data: alerts, isLoading: loadingAlerts, error: errorAlerts } = useOperationalAlerts();
  const { data: promises, isLoading: loadingPromises, error: errorPromises } = usePromisesDueToday();
  const { data: boletos, isLoading: loadingBoletos, error: errorBoletos } = useBoletosDueToday();
  const { data: cases, isLoading: loadingCases, error: errorCases } = useRecentCases();

  const a = alerts as OperationalAlerts | undefined;
  const hasAlerts = a && (a.promises_due_today > 0 || a.promises_overdue > 0 || a.boletos_due_today > 0 || a.pending_approvals > 0 || a.overdue_tasks > 0);

  return (
    <div className="space-y-6">
        {/* Alert Bar */}
        {loadingAlerts ? (
          <Skeleton className="h-11 w-full rounded-lg" />
        ) : errorAlerts ? (
          <ErrorState message="Erro ao carregar alertas" />
        ) : a ? (
          <div className={`rounded-lg border px-4 py-2.5 flex items-center gap-3 flex-wrap ${
            hasAlerts
              ? 'bg-[hsl(var(--color-warning-50))] border-[hsl(var(--color-warning-200))]'
              : 'bg-[hsl(var(--color-success-50))] border-[hsl(var(--color-success-200))]'
          }`}>
            {!hasAlerts ? (
              <div className="flex items-center gap-2 text-[hsl(var(--color-success-700))]">
                <CheckCircle className="h-4 w-4" />
                <span className="text-sm font-medium">Operação em dia — nenhum alerta pendente</span>
              </div>
            ) : (
              <>
                {a.promises_due_today > 0 && (
                  <span className="status-badge status-danger cursor-pointer" onClick={() => navigate('/cases?promise=due_today')}>
                    Promessas hoje: {a.promises_due_today}
                  </span>
                )}
                {a.promises_overdue > 0 && (
                  <span className="status-badge status-danger">
                    Promessas vencidas: {a.promises_overdue}
                  </span>
                )}
                {a.boletos_due_today > 0 && (
                  <span className="status-badge status-warning cursor-pointer" onClick={() => navigate('/boletos')}>
                    Boletos vencendo: {a.boletos_due_today}
                  </span>
                )}
                {a.pending_approvals > 0 && (
                  <span className="status-badge status-pending cursor-pointer" onClick={() => navigate('/approvals')}>
                    Aprovações: {a.pending_approvals}
                  </span>
                )}
                {a.overdue_tasks > 0 && (
                  <span className="status-badge status-warning">
                    Tarefas atrasadas: {a.overdue_tasks}
                  </span>
                )}
                {a.cases_without_contact_7d > 0 && (
                  <span className="status-badge status-neutral">
                    Sem contato 7d+: {a.cases_without_contact_7d}
                  </span>
                )}
              </>
            )}
          </div>
        ) : null}

        {/* Situation Cards */}
        {a && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/cases?priority=alta')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Prioritários</p>
                <p className="text-xl font-semibold">{a.promises_overdue + a.boletos_overdue_recent}</p>
                <p className="text-2xs text-muted-foreground mt-1">Ação imediata</p>
              </CardContent>
            </Card>
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/operator-inbox')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Aguardando Humano</p>
                <p className="text-xl font-semibold">{a.pending_handoffs}</p>
                <p className="text-2xs text-muted-foreground mt-1">Handoffs pendentes</p>
              </CardContent>
            </Card>
            <Card className="metric-card cursor-pointer" onClick={() => navigate('/approvals')}>
              <CardContent className="p-0">
                <p className="section-label mb-2">Aguard. Aprovação</p>
                <p className="text-xl font-semibold">{a.pending_approvals}</p>
              </CardContent>
            </Card>
            <Card className="metric-card">
              <CardContent className="p-0">
                <p className="section-label mb-2">Tarefas Atrasadas</p>
                <p className="text-xl font-semibold">{a.overdue_tasks}</p>
              </CardContent>
            </Card>
            <Card className="metric-card">
              <CardContent className="p-0">
                <p className="section-label mb-2">Sem Contato 7d+</p>
                <p className="text-xl font-semibold">{a.cases_without_contact_7d}</p>
              </CardContent>
            </Card>
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-4">
          {/* Promises Due Today */}
          <Card>
            <CardHeader className="pb-2 px-5 pt-5">
              <CardTitle className="text-md font-medium flex items-center gap-2">
                Promessas Vencendo Hoje
                {(promises as PromiseDueToday[] | undefined)?.length ? (
                  <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-2xs font-medium">
                    {(promises as PromiseDueToday[]).length}
                  </span>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              {loadingPromises ? (
                <Skeleton className="h-24 w-full" />
              ) : errorPromises ? (
                <ErrorState message="Erro ao carregar promessas" />
              ) : !promises || (promises as PromiseDueToday[]).length === 0 ? (
                <EmptyState message="Nenhuma promessa vencendo hoje" />
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {(promises as PromiseDueToday[]).map((p) => (
                    <div
                      key={p.id}
                      className={`px-3 py-2.5 rounded-md border space-y-1 cursor-pointer transition-colors duration-[120ms] ${
                        p.is_overdue
                          ? 'border-[hsl(var(--color-danger-200))] bg-[hsl(var(--color-danger-50))] hover:bg-[hsl(var(--color-danger-50)/0.8)]'
                          : 'bg-secondary/50 hover:bg-secondary'
                      }`}
                      onClick={() => navigate(`/cases/${p.case_id}`)}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{p.debtor_name}</span>
                        <span className="text-sm font-semibold font-mono tabular-nums">{formatCurrency(p.promised_value)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-2xs text-muted-foreground font-mono">{p.case_number}</span>
                        {p.is_overdue && (
                          <span className="status-badge status-danger">Vencida</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Boletos Due Today */}
          <Card>
            <CardHeader className="pb-2 px-5 pt-5">
              <CardTitle className="text-md font-medium flex items-center gap-2">
                Boletos Vencendo Hoje
                {(boletos as BoletoDueToday[] | undefined)?.length ? (
                  <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-[hsl(var(--color-warning-500))] text-white text-2xs font-medium">
                    {(boletos as BoletoDueToday[]).length}
                  </span>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              {loadingBoletos ? (
                <Skeleton className="h-24 w-full" />
              ) : errorBoletos ? (
                <ErrorState message="Erro ao carregar boletos" />
              ) : !boletos || (boletos as BoletoDueToday[]).length === 0 ? (
                <EmptyState message="Nenhum boleto vencendo hoje" />
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {(boletos as BoletoDueToday[]).map((b) => (
                    <div
                      key={b.id}
                      className={`px-3 py-2.5 rounded-md border space-y-1 cursor-pointer transition-colors duration-[120ms] ${
                        b.is_overdue
                          ? 'border-[hsl(var(--color-danger-200))] bg-[hsl(var(--color-danger-50))] hover:bg-[hsl(var(--color-danger-50)/0.8)]'
                          : 'bg-secondary/50 hover:bg-secondary'
                      }`}
                      onClick={() => navigate(`/cases/${b.case_id}`)}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{b.debtor_name}</span>
                        <span className="text-sm font-semibold font-mono tabular-nums">{formatCurrency(b.value)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-2xs text-muted-foreground font-mono">{b.boleto_number}</span>
                        <div className="flex items-center gap-2">
                          {b.sent_via && (
                            <span className="text-2xs text-muted-foreground">via {b.sent_via}</span>
                          )}
                          {b.is_overdue && (
                            <span className="status-badge status-danger">Vencido</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Priority Queue */}
        <Card className="overflow-hidden">
          <CardHeader className="pb-0 px-5 pt-5">
            <CardTitle className="text-md font-medium">Fila do Dia — Casos Prioritários</CardTitle>
          </CardHeader>
          <CardContent className="p-0 mt-4">
            {loadingCases ? (
              <div className="p-6"><Skeleton className="h-32 w-full" /></div>
            ) : errorCases ? (
              <ErrorState message="Erro ao carregar fila" />
            ) : !cases || (cases as RecentCase[]).length === 0 ? (
              <EmptyState message="Nenhum caso na fila" />
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Prioridade</th>
                      <th>Caso</th>
                      <th>Devedor</th>
                      <th className="text-right">Valor</th>
                      <th>Estágio</th>
                      <th className="text-center">Dívidas</th>
                      <th>Score</th>
                      <th>Próxima Ação</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(cases as RecentCase[]).map((c) => (
                      <tr key={c.id}>
                        <td>
                          <span className={`status-badge ${
                            c.priority === 'critica' || c.priority === 'alta' ? 'status-danger'
                            : c.priority === 'media' ? 'status-warning'
                            : 'status-neutral'
                          }`}>
                            {c.priority || 'normal'}
                          </span>
                        </td>
                        <td className="text-2xs text-muted-foreground font-mono">{c.id?.slice(0, 8)}</td>
                        <td>
                          <p className="font-medium">{c.debtor_name}</p>
                          <p className="text-2xs text-muted-foreground font-mono">{c.debtor_document}</p>
                        </td>
                        <td className="text-right font-mono tabular-nums font-medium">{formatCurrency(c.total_debt)}</td>
                        <td>
                          <span className={`status-badge ${getStageClass(c.stage)}`}>
                            {STAGE_LABELS[c.stage] || c.stage}
                          </span>
                        </td>
                        <td className="text-center tabular-nums">{c.debt_count}</td>
                        <td>
                          <div className="flex items-center gap-1">
                            <div className="h-1.5 w-8 bg-secondary rounded-full">
                              <div
                                className={`h-full rounded-full ${c.contact_score > 70 ? 'bg-[hsl(var(--color-success-500))]' : c.contact_score > 40 ? 'bg-[hsl(var(--color-warning-500))]' : 'bg-[hsl(var(--color-danger-500))]'}`}
                                style={{ width: `${c.contact_score}%` }}
                              />
                            </div>
                            <span className="text-2xs text-muted-foreground tabular-nums">{c.contact_score}</span>
                          </div>
                        </td>
                        <td className="text-sm">{c.next_action || '—'}</td>
                        <td>
                          <Button size="sm" variant="outline" className="h-7 text-2xs" onClick={() => navigate(`/cases/${c.id}`)}>
                            Abrir
                          </Button>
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
  );
}

export default function OperationalDashboardPage() {
  const [tab, setTab] = useState("overview");

  return (
    <AppLayout>
      <Tabs value={tab} onValueChange={setTab} className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Dashboard Operacional</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Controle tático do dia a dia</p>
          </div>
          <div className="flex flex-col sm:items-end gap-2 w-full sm:w-auto">
            <TabsList className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex h-auto sm:h-10">
              <TabsTrigger value="overview">Visão geral</TabsTrigger>
              <TabsTrigger value="charges">Gestão de Cobranças</TabsTrigger>
              <TabsTrigger value="ai-control">Controle da IA</TabsTrigger>
            </TabsList>
            <div className="flex items-center gap-2 text-2xs text-muted-foreground justify-end">
              <Loader2 className="h-3 w-3 animate-spin" />
              Atualiza a cada 2 min
            </div>
          </div>
        </div>

        {tab === "overview" && <OperationalOverviewTab />}
        {tab === "charges" && <ChargeManagementSection />}
        {tab === "ai-control" && <AIControlTab />}
      </Tabs>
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
