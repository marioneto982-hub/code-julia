import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  type AIControlPeriod,
  resolveAIControlPeriod,
} from "@/features/ai-control/periodResolver";
import { fetchAIControlMetrics } from "@/features/ai-control/fetchAIControlMetrics";
import { computeAIControlReplyRate } from "@/features/ai-control/replyRate";

export type { AIControlPeriod };

/** Limites temporais alinhados ao último snapshot de KPIs (quando há dados para o período atual). */
export interface AIControlMetricsFilters {
  dateFrom: string;
  dateTo: string;
  tenantId: string | null;
}

export interface AIControlKpis {
  sentMessages: number;
  humanReplies: number;
  replyRate: number;
  sessions: number;
}

export interface AIControlMetricsDiagnostics {
  partialData: boolean;
  warnings: string[];
  lastUpdatedAt: string | null;
}

export interface UseAIControlMetricsResult {
  period: AIControlPeriod;
  filters: AIControlMetricsFilters;
  kpis: AIControlKpis;
  diagnostics: AIControlMetricsDiagnostics;
  isLoading: boolean;
  isError: boolean;
  errorMessage: string | null;
  refetch: () => Promise<unknown>;
}

export function useAIControlMetrics(
  period: AIControlPeriod,
): UseAIControlMetricsResult {
  const { tenantId } = useAuth();
  const resolved = resolveAIControlPeriod(period);
  const enabled = !!tenantId;

  const query = useQuery({
    queryKey: ["ai-control-metrics", tenantId, period],
    queryFn: () => {
      if (!tenantId) {
        throw new Error("Tenant não disponível para métricas de controle da IA.");
      }
      return fetchAIControlMetrics(tenantId, period);
    },
    enabled,
  });

  return useMemo((): UseAIControlMetricsResult => {
    const payload = query.data;
    const sentMessages = payload?.sentMessages ?? 0;
    const humanReplies = payload?.humanReplies ?? 0;
    const sessions = payload?.sessions ?? 0;

    const kpis: AIControlKpis = {
      sentMessages,
      humanReplies,
      replyRate: computeAIControlReplyRate(sentMessages, humanReplies),
      sessions,
    };

    const partialData = payload?.partialData ?? false;
    const diagnostics: AIControlMetricsDiagnostics = {
      partialData,
      warnings: partialData ? (payload?.warnings ?? []) : [],
      lastUpdatedAt: payload?.lastUpdatedAt ?? null,
    };

    const errorMessage =
      query.error instanceof Error
        ? query.error.message
        : query.error != null
          ? String(query.error)
          : null;

    const samePeriodSnapshot =
      payload !== undefined && payload.appliedPeriod === period;
    const bounds = samePeriodSnapshot
      ? { dateFrom: payload.dateFrom, dateTo: payload.dateTo }
      : { dateFrom: resolved.dateFrom, dateTo: resolved.dateTo };

    return {
      period,
      filters: {
        dateFrom: bounds.dateFrom,
        dateTo: bounds.dateTo,
        tenantId,
      },
      kpis,
      diagnostics,
      isLoading: enabled && query.isLoading,
      isError: query.isError,
      errorMessage,
      refetch: () => query.refetch(),
    };
  }, [
    period,
    resolved.dateFrom,
    resolved.dateTo,
    tenantId,
    enabled,
    query.data,
    query.isLoading,
    query.isError,
    query.error,
    query.refetch,
  ]);
}
