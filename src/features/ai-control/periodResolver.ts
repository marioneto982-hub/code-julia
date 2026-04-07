/** Limites de período para a aba Controle da IA (alinhado ao calendário local). */

export type AIControlPeriod = "today" | "yesterday" | "7d";

/** Rótulos únicos para seletor e para `ResolvedPeriod.label`. */
export const AI_CONTROL_PERIOD_LABEL: Record<AIControlPeriod, string> = {
  today: "Hoje",
  yesterday: "Ontem",
  "7d": "7 dias",
};

export const AI_CONTROL_PERIOD_SEQUENCE = [
  "today",
  "yesterday",
  "7d",
] as const satisfies readonly AIControlPeriod[];

export function getAIControlPeriodSelectorOptions(): {
  value: AIControlPeriod;
  label: string;
}[] {
  return AI_CONTROL_PERIOD_SEQUENCE.map((value) => ({
    value,
    label: AI_CONTROL_PERIOD_LABEL[value],
  }));
}

/**
 * Intervalo semiaberto [dateFrom, dateTo) em ISO 8601 (calendário local):
 * - dateFrom: inclusivo (filtros com gte)
 * - dateTo: exclusivo (filtros com lt), sem sobreposição entre “Ontem” e “Hoje”.
 */
export interface ResolvedPeriod {
  period: AIControlPeriod;
  label: string;
  dateFrom: string;
  dateTo: string;
}

function startOfLocalDay(reference: Date): Date {
  const d = new Date(reference);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * `yesterday`: [início de ontem, início de hoje).
 * `today` / `7d`: [dateFrom, instante atual do resolve), exclusivo no teto.
 */
export function resolveAIControlPeriod(
  period: AIControlPeriod,
): ResolvedPeriod {
  const now = new Date();
  const startToday = startOfLocalDay(now);

  if (period === "today") {
    return {
      period,
      label: AI_CONTROL_PERIOD_LABEL[period],
      dateFrom: startToday.toISOString(),
      dateTo: now.toISOString(),
    };
  }

  if (period === "yesterday") {
    const startYesterday = new Date(startToday);
    startYesterday.setDate(startYesterday.getDate() - 1);
    return {
      period,
      label: AI_CONTROL_PERIOD_LABEL[period],
      dateFrom: startYesterday.toISOString(),
      dateTo: startToday.toISOString(),
    };
  }

  const start7d = new Date(startToday);
  start7d.setDate(start7d.getDate() - 6);

  return {
    period,
    label: AI_CONTROL_PERIOD_LABEL[period],
    dateFrom: start7d.toISOString(),
    dateTo: now.toISOString(),
  };
}
