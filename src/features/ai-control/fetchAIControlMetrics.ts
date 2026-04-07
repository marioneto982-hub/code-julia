import { supabase } from "@/integrations/supabase/client";
import { AI_CONTROL_METRICS } from "@/features/ai-control/metricDefinitions";
import {
  type AIControlPeriod,
  resolveAIControlPeriod,
} from "@/features/ai-control/periodResolver";
import {
  getHumanRepliesCount,
  getSentMessagesCount,
  getSessionsCount,
} from "@/features/ai-control/queries";

export interface AIControlMetricsPayload {
  appliedPeriod: AIControlPeriod;
  dateFrom: string;
  dateTo: string;
  sentMessages: number;
  humanReplies: number;
  sessions: number;
  warnings: string[];
  partialData: boolean;
  lastUpdatedAt: string;
}

function rejectionMessage(reason: unknown): string {
  if (reason instanceof Error) {
    return reason.message;
  }
  return typeof reason === "string" ? reason : "erro desconhecido";
}

export async function fetchAIControlMetrics(
  tenantId: string,
  period: AIControlPeriod,
): Promise<AIControlMetricsPayload> {
  const { dateFrom, dateTo } = resolveAIControlPeriod(period);

  const settled = await Promise.allSettled([
    getSentMessagesCount(supabase, tenantId, dateFrom, dateTo),
    getHumanRepliesCount(supabase, tenantId, dateFrom, dateTo),
    getSessionsCount(supabase, tenantId, dateFrom, dateTo),
  ]);

  const warnings: string[] = [];
  let sentMessages = 0;
  let humanReplies = 0;
  let sessions = 0;
  let fulfilled = 0;

  const metricLabels = [
    AI_CONTROL_METRICS.sentMessages.label,
    AI_CONTROL_METRICS.humanReplies.label,
    AI_CONTROL_METRICS.sessions.label,
  ] as const;

  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      fulfilled += 1;
      if (index === 0) {
        sentMessages = result.value;
      } else if (index === 1) {
        humanReplies = result.value;
      } else {
        sessions = result.value;
      }
    } else {
      warnings.push(
        `${metricLabels[index]}: ${rejectionMessage(result.reason)}`,
      );
    }
  });

  if (fulfilled === 0) {
    throw new Error(
      warnings.length > 0
        ? warnings.join(" | ")
        : "Não foi possível carregar as métricas de controle da IA.",
    );
  }

  return {
    appliedPeriod: period,
    dateFrom,
    dateTo,
    sentMessages,
    humanReplies,
    sessions,
    warnings,
    partialData: fulfilled < settled.length,
    lastUpdatedAt: new Date().toISOString(),
  };
}
