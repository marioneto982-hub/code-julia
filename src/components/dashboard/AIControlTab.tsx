import { useMemo, useState } from "react";
import { AlertTriangle, Building2, CheckCircle, Info, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AIControlPeriod } from "@/features/ai-control/periodResolver";
import { getAIControlPeriodSelectorOptions } from "@/features/ai-control/periodResolver";
import { useAIControlMetrics } from "@/hooks/useAIControlMetrics";
import {
  useConversationErrors,
  getErrorLabel,
} from "@/hooks/useConversationErrors";
import { AI_CONTROL_METRICS, type AIControlMetricKey } from "@/features/ai-control/metricDefinitions";
import { JuliaHealthCard } from "@/components/dashboard/JuliaHealthCard";
import { ActiveAIConversations } from "@/components/dashboard/ActiveAIConversations";
import { useAuth } from "@/contexts/AuthContext";

const PERIOD_OPTIONS = getAIControlPeriodSelectorOptions();

const ERRORS_DISPLAY_MAX = 100;

const KPI_TOP_ORDER = [
  "sentMessages",
  "humanReplies",
  "replyRate",
  "sessions",
] as const satisfies readonly AIControlMetricKey[];

const KPI_PERIOD_CAPTION = "no período";

/** Sem tenant após auth: indisponibilidade de contexto (não é “período zerado”). */
const NO_TENANT_MESSAGE =
  "Nenhum tenant (carteira) vinculado à sua sessão. Métricas e erros desta aba não foram carregados.";

function ContextUnavailableState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 px-2 text-muted-foreground">
      <Building2 className="h-8 w-8 mb-2 opacity-35 shrink-0" aria-hidden />
      <p className="text-sm text-center max-w-md leading-snug">{message}</p>
    </div>
  );
}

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

function formatErrorRowTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function yesNo(v: boolean): string {
  return v ? "Sim" : "Não";
}

function KpiGridSkeleton() {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="metric-card">
          <CardContent className="p-5">
            <Skeleton className="h-4 w-24 mb-3" />
            <Skeleton className="h-8 w-16 mb-2" />
            <Skeleton className="h-3 w-32" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function AIControlTab() {
  const [period, setPeriod] = useState<AIControlPeriod>("today");
  const { isLoading: authLoading } = useAuth();
  const {
    filters,
    kpis,
    diagnostics,
    isLoading: metricsLoading,
    isError,
    errorMessage,
    refetch,
  } = useAIControlMetrics(period);

  /** Mesmo intervalo retornado por useAIControlMetrics (snapshot das KPIs ou resolve do período até carregar). */
  const conversationErrorFilters = useMemo(
    () => ({
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    }),
    [filters.dateFrom, filters.dateTo],
  );

  const {
    data: errorsRaw,
    isLoading: loadingErrors,
    isError: errorsIsError,
    error: errorsError,
    refetch: refetchErrors,
  } = useConversationErrors(conversationErrorFilters);

  const errorsList = errorsRaw ?? [];
  const errorsShown = errorsList.slice(0, ERRORS_DISPLAY_MAX);

  const errorsErrorMessage =
    errorsError instanceof Error
      ? errorsError.message
      : errorsError
        ? String(errorsError)
        : "Erro ao carregar erros de conversa";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {PERIOD_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              type="button"
              variant={period === opt.value ? "default" : "outline"}
              size="sm"
              className="h-8"
              onClick={() => setPeriod(opt.value)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 text-muted-foreground"
          onClick={() => {
            void refetch();
            void refetchErrors();
          }}
        >
          <RefreshCw className="h-3.5 w-3.5 mr-1.5 opacity-70" />
          Atualizar
        </Button>
      </div>

      {filters.tenantId &&
        diagnostics.partialData &&
        !isError &&
        diagnostics.warnings.length > 0 && (
        <Alert variant="default" className="border-[hsl(var(--color-warning-200))] bg-[hsl(var(--color-warning-50))]">
          <AlertTriangle className="h-4 w-4 text-[hsl(var(--color-warning-700))]" />
          <AlertTitle className="text-[hsl(var(--color-warning-900))]">
            Dados parciais
          </AlertTitle>
          <AlertDescription className="text-sm text-[hsl(var(--color-warning-800))]">
            <ul className="list-disc pl-4 mt-1 space-y-0.5">
              {diagnostics.warnings.map((w, i) => (
                <li key={`${i}-${w}`}>{w}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {authLoading ? (
        <KpiGridSkeleton />
      ) : !filters.tenantId ? (
        <ContextUnavailableState message={NO_TENANT_MESSAGE} />
      ) : isError ? (
        <ErrorState
          message={errorMessage ?? "Não foi possível carregar as métricas de controle da IA."}
        />
      ) : metricsLoading ? (
        <KpiGridSkeleton />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {KPI_TOP_ORDER.map((metricKey) => {
            const def = AI_CONTROL_METRICS[metricKey];
            const value = kpis[metricKey];
            return (
              <Card key={metricKey} className="metric-card">
                <CardContent className="p-0 px-5 py-5">
                  <div className="flex items-start gap-1 mb-2">
                    <p className="section-label mb-0">{def.label}</p>
                    {metricKey === "replyRate" ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="mt-0.5 text-muted-foreground/60 hover:text-muted-foreground shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Limitação da taxa de resposta"
                          >
                            <Info className="h-3.5 w-3.5" strokeWidth={2} />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[14rem] text-xs leading-snug">
                          Razão entre totais no período — indicador operacional, sem atribuição causal entre envios e respostas.
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                  </div>
                  <p className="text-xl font-semibold tabular-nums">
                    {metricKey === "replyRate" ? `${value}%` : value}
                  </p>
                  {metricKey === "replyRate" ? (
                    <Progress value={value} className="h-1.5 mt-2" />
                  ) : null}
                  <p className="text-2xs text-muted-foreground mt-1">
                    {metricKey === "replyRate"
                      ? `${KPI_PERIOD_CAPTION} · derivada`
                      : KPI_PERIOD_CAPTION}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {authLoading || filters.tenantId ? (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-2xs text-muted-foreground leading-tight px-0.5">
              Indicador independente do filtro de período
            </p>
            <JuliaHealthCard />
          </div>
          <div className="space-y-1.5 min-w-0">
            <p className="text-2xs text-muted-foreground leading-tight px-0.5">
              Visão em tempo real · independente do filtro de período
            </p>
            <ActiveAIConversations />
          </div>
        </div>
      ) : null}

      <Card>
        <CardHeader className="pb-2 px-5 pt-5">
          <CardTitle className="text-md font-medium">Erros no período</CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          {authLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : !filters.tenantId ? (
            <ContextUnavailableState message={NO_TENANT_MESSAGE} />
          ) : loadingErrors ? (
            <Skeleton className="h-40 w-full" />
          ) : errorsIsError ? (
            <ErrorState message={errorsErrorMessage} />
          ) : errorsShown.length === 0 ? (
            <EmptyState message="Nenhum erro registrado neste período" />
          ) : (
            <div className="space-y-2">
              {errorsList.length > ERRORS_DISPLAY_MAX && (
                <p className="text-2xs text-muted-foreground">
                  Exibindo {ERRORS_DISPLAY_MAX} de {errorsList.length} registros.
                </p>
              )}
              <div className="rounded-md border max-h-[28rem] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Horário</TableHead>
                      <TableHead>Devedor</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead className="text-center">Fase</TableHead>
                      <TableHead className="text-center">Autocorrigido</TableHead>
                      <TableHead className="text-center">Requer humano</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {errorsShown.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap text-muted-foreground text-xs">
                          {formatErrorRowTime(row.created_at)}
                        </TableCell>
                        <TableCell className="text-sm">
                          {row.devedor_nome ?? "—"}
                        </TableCell>
                        <TableCell className="text-sm">
                          {getErrorLabel(row.tipo_erro)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          {row.fase_atual ?? "—"}
                        </TableCell>
                        <TableCell className="text-center text-sm">
                          {yesNo(row.autocorrigido)}
                        </TableCell>
                        <TableCell className="text-center text-sm">
                          {yesNo(row.requer_humano)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
