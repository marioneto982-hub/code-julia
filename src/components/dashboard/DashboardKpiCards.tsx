import { QrCode, Percent, FileSignature, ArrowRight, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

interface DashboardKpiCardsProps {
  pendingApprovalCount: number;
  pixTodayCount: number;
  aiConversionRate: number | null;
  loading?: boolean;
}

function KpiSkeleton() {
  return (
    <div className="metric-card space-y-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-4 w-4 rounded" />
      </div>
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

function ConversionTrend({ rate }: { rate: number }) {
  if (rate >= 10) {
    return (
      <span className="flex items-center gap-0.5 text-[hsl(var(--color-success-700))] text-xs font-medium">
        <TrendingUp className="h-3 w-3" />
        Boa
      </span>
    );
  }
  if (rate >= 5) {
    return (
      <span className="flex items-center gap-0.5 text-[hsl(var(--color-warning-700))] text-xs font-medium">
        <Minus className="h-3 w-3" />
        Regular
      </span>
    );
  }
  return (
    <span className="flex items-center gap-0.5 text-destructive text-xs font-medium">
      <TrendingDown className="h-3 w-3" />
      Baixa
    </span>
  );
}

export function DashboardKpiCards({
  pendingApprovalCount,
  pixTodayCount,
  aiConversionRate,
  loading = false,
}: DashboardKpiCardsProps) {
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
      </div>
    );
  }

  const hasPending = pendingApprovalCount > 0;

  return (
    <TooltipProvider>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

        {/* ── Acordos Pendentes ── */}
        <Card
          className={cn(
            "metric-card cursor-pointer group",
            hasPending && "border-destructive/50 bg-[hsl(var(--color-danger-50))]",
          )}
          onClick={() => navigate("/approval-queue")}
          role="button"
          aria-label={`${pendingApprovalCount} acordos pendentes de aprovação`}
        >
          <CardContent className="p-0">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-1.5">
                <FileSignature
                  className={cn(
                    "h-4 w-4 shrink-0",
                    hasPending ? "text-destructive" : "text-muted-foreground",
                  )}
                />
                <p className="section-label leading-none">Acordos Pendentes</p>
              </div>
              {hasPending && (
                <Badge
                  className="bg-destructive text-destructive-foreground text-xs px-1.5 py-0.5 leading-none tabular-nums"
                  aria-label={`${pendingApprovalCount} pendentes`}
                >
                  {pendingApprovalCount}
                </Badge>
              )}
            </div>

            <p
              className={cn(
                "text-3xl font-bold tracking-tight tabular-nums",
                hasPending ? "text-destructive" : "text-foreground",
              )}
            >
              {pendingApprovalCount}
            </p>

            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-muted-foreground">
                {hasPending ? "Ação necessária" : "Nenhum pendente"}
              </p>
              <Button
                size="sm"
                variant="ghost"
                className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground gap-0.5"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("/approval-queue");
                }}
                aria-label="Ver fila de aprovação"
              >
                Ver fila
                <ArrowRight className="h-3 w-3" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ── PIX Gerados Hoje ── */}
        <Card
          className="metric-card cursor-pointer group"
          onClick={() => navigate("/auto-billing")}
          role="button"
          aria-label={`${pixTodayCount} cobranças PIX geradas hoje`}
        >
          <CardContent className="p-0">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-1.5">
                <QrCode className="h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="section-label leading-none">Cobrança Automática</p>
              </div>
            </div>

            <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {pixTodayCount}
            </p>

            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-muted-foreground">PIX gerados hoje</p>
              <Button
                size="sm"
                variant="ghost"
                className="h-auto p-0 text-xs text-muted-foreground hover:text-foreground gap-0.5"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("/auto-billing");
                }}
                aria-label="Ver cobrança automática"
              >
                Ver cobranças
                <ArrowRight className="h-3 w-3" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ── Taxa de Conversão IA ── */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Card
              className="metric-card group"
              role="region"
              aria-label="Taxa de conversão da IA"
            >
              <CardContent className="p-0">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-1.5">
                    <Percent className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <p className="section-label leading-none">Conversão IA</p>
                  </div>
                  {aiConversionRate !== null && (
                    <ConversionTrend rate={aiConversionRate} />
                  )}
                </div>

                {aiConversionRate === null ? (
                  <p className="text-xl font-medium text-muted-foreground">Sem dados</p>
                ) : (
                  <p
                    className={cn(
                      "text-3xl font-bold tracking-tight tabular-nums",
                      aiConversionRate >= 10
                        ? "text-[hsl(var(--color-success-700))]"
                        : aiConversionRate >= 5
                          ? "text-[hsl(var(--color-warning-700))]"
                          : "text-destructive",
                    )}
                  >
                    {aiConversionRate}%
                  </p>
                )}

                {aiConversionRate !== null && (
                  <div className="mt-3 space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          aiConversionRate >= 10
                            ? "bg-[hsl(var(--color-success-500))]"
                            : aiConversionRate >= 5
                              ? "bg-[hsl(var(--color-warning-500))]"
                              : "bg-destructive",
                        )}
                        style={{ width: `${Math.min(aiConversionRate * 5, 100)}%` }}
                        role="progressbar"
                        aria-valuenow={aiConversionRate}
                        aria-valuemin={0}
                        aria-valuemax={20}
                        aria-label={`Taxa de conversão: ${aiConversionRate}%`}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">Acordos / conversas iniciadas</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-xs text-xs">
            Percentual de conversas iniciadas pela IA que resultaram em acordos assinados, enviados ou aguardando revisão.
          </TooltipContent>
        </Tooltip>

      </div>
    </TooltipProvider>
  );
}
