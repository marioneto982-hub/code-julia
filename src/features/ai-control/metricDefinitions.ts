/** Definições oficiais das métricas da aba Controle da IA (somente metadados; sem I/O). */

export type AIControlMetricKey =
  | "sentMessages"
  | "humanReplies"
  | "replyRate"
  | "sessions";

export type AIControlMetricUnit = "count" | "percent" | "composite";

export interface MetricDefinition {
  key: AIControlMetricKey;
  label: string;
  description: string;
  sourceTable: string;
  dateField: string | null;
  unit: AIControlMetricUnit;
  formulaDescription: string;
  limitations: string;
}

const sentMessages: MetricDefinition = {
  key: "sentMessages",
  label: "Mensagens enviadas",
  description:
    "Total de registros de comunicação enviados no período, por tenant.",
  sourceTable: "communication_logs",
  dateField: "sent_at",
  unit: "count",
  formulaDescription:
    "COUNT(*) em communication_logs com tenant_id e sent_at no semiaberto [dateFrom, dateTo) (gte + lt).",
  limitations:
    "Não filtra por status de entrega; inclui pending, sent, failed etc. conforme gravado.",
};

const humanReplies: MetricDefinition = {
  key: "humanReplies",
  label: "Respostas humanas",
  description:
    "Interações do devedor registradas no período, tratadas como resposta humana.",
  sourceTable: "case_interactions",
  dateField: "occurred_at",
  unit: "count",
  formulaDescription:
    "COUNT(*) em case_interactions com tenant_id, emitter_type = 'human' e occurred_at no semiaberto [dateFrom, dateTo) (gte + lt).",
  limitations:
    "Reflete o que foi persistido em case_interactions; não equivale a abrir transcript bruto.",
};

const replyRate: MetricDefinition = {
  key: "replyRate",
  label: "Taxa de resposta",
  description:
    "Indicador operacional derivado: razão no mesmo período entre contagens de respostas humanas (case_interactions) e de mensagens enviadas (communication_logs). Não pareia evento a evento nem mede efeito causal.",
  sourceTable: "communication_logs + case_interactions (derivado)",
  dateField: null,
  unit: "percent",
  formulaDescription:
    "round((humanReplies / sentMessages) * 100) quando sentMessages > 0; fora disso é indefinido na UI.",
  limitations:
    "Bases e janelas distintas; pode exceder 100% ou não refletir o fluxo real linha a linha. Serve como leitura operacional aproximada, não como atribuição perfeita ou prova de que cada resposta decorre de um envio específico.",
};

const sessions: MetricDefinition = {
  key: "sessions",
  label: "Sessões de IA",
  description:
    "Sessões da IA iniciadas no período, com quebra por status quando aplicável.",
  sourceTable: "ai_sessions",
  dateField: "started_at",
  unit: "composite",
  formulaDescription:
    "COUNT(*) em ai_sessions com tenant_id e started_at no semiaberto [dateFrom, dateTo) (gte + lt).",
  limitations:
    "No MVP são apenas contagens totais no período; quebra por status é evolução. Volume muito grande pode exigir agregação no banco.",
};

export const AI_CONTROL_METRICS: Record<
  AIControlMetricKey,
  MetricDefinition
> = {
  sentMessages,
  humanReplies,
  replyRate,
  sessions,
};
