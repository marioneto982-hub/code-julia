/**
 * RECUPERACRM — Júlia: catálogo central de nomes de evento operacional.
 *
 * ETAPA 5. Centralizar os nomes de evento evita typos espalhados pelo
 * ai-agent e permite teste deterministico de "este nome existe e é único".
 *
 * Volume: baixo. Nenhum destes eventos é emitido por turno do cliente
 * sem motivo — só nas decisões de fato (detecção, simulação, bloqueio).
 *
 * Como usar:
 *   import { JULIA_EVENTS } from "../_shared/julia-events.ts";
 *   juliaOpInfo(JULIA_EVENTS.installment_question_detected, { phase, kind, n });
 */
export const JULIA_EVENTS = {
  /** Cliente fez uma pergunta sobre valor/parcela (helper detectInstallmentQuestion). */
  installment_question_detected: "installment_question_detected",
  /** Sistema gerou tabela determinística de simulação (buildInstallmentAnswer). */
  installment_simulation_generated: "installment_simulation_generated",
  /** Detecção positiva mas faltou dado (valorTotal/Principal) — não inventou. */
  installment_answer_missing_value: "installment_answer_missing_value",
  /** Anti-loop ETAPA 3: detectStuckRecondution disparou e substituímos a resposta. */
  repeat_question_blocked: "repeat_question_blocked",
  /** Gate ETAPA 4: closingIntentAllowed bloqueou subida para fechamento. */
  closing_gate_blocked: "closing_gate_blocked",
  /** Decisão de transição de fase tomada pelo sistema (Phase 4→5 ou afins). */
  phase_transition_decision: "phase_transition_decision",
} as const;

export type JuliaEventName = (typeof JULIA_EVENTS)[keyof typeof JULIA_EVENTS];
