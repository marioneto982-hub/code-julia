/**
 * RECUPERACRM — Julia Consultation Decision
 * 
 * Decide se a Julia deve consultar o agente IA antes de responder,
 * com base no entendimento estruturado e na memória curta.
 */

import type { StructuredUnderstanding } from "./julia-understanding.ts";
import type { ShortTermMemory } from "./julia-memory.ts";

export interface ConsultDecision {
  shouldConsult: boolean;
  reasons: string[];
  priority: "low" | "medium" | "high";
}

/**
 * Determina se Julia deve consultar o agente IA antes de responder.
 * 
 * Retorna true em cenários ambíguos onde uma resposta direta pode causar
 * dano à negociação ou à experiência do devedor.
 */
export function shouldConsultAiAgent(
  understanding: StructuredUnderstanding,
  memory: ShortTermMemory,
  context: {
    currentPhase: number;
    turn: number;
    alreadyConsultedAi?: boolean;
  },
): ConsultDecision {
  // Anti-loop: never consult if already consulted this turn
  if (context.alreadyConsultedAi) {
    return { shouldConsult: false, reasons: ["anti_loop"], priority: "low" };
  }

  // Phase 1 is a deterministic greeting — never consult
  if (context.currentPhase <= 1) {
    return { shouldConsult: false, reasons: ["phase1_deterministic"], priority: "low" };
  }

  const reasons: string[] = [];
  let priority: "low" | "medium" | "high" = "low";

  // 1. Low confidence
  if (understanding.confidence < 80) {
    reasons.push("confianca_abaixo_80");
    priority = "medium";
  }

  // 2. Short context-dependent message
  if (understanding.ambiguityFlags.includes("resposta_curta_dependente_contexto")) {
    reasons.push("resposta_curta_dependente_contexto");
    priority = "medium";
  }

  // 3. Multiple candidate intents
  if (understanding.candidateIntents.length > 1) {
    reasons.push("multiplas_intencoes_plausiveis");
    priority = "medium";
  }

  // 4. Client says already paid
  if (memory.flags.jaPagou && !memory.flags.contestouDivida) {
    reasons.push("alega_pagamento_contexto_inconsistente");
    priority = "high";
  }

  // 5. Debt contestation
  if (understanding.ambiguityFlags.includes("contestacao_divida")) {
    reasons.push("contestacao_divida");
    priority = "high";
  }

  // 6. Unclear discount/installment request
  if (understanding.intent === "negotiation_request" && understanding.missingSlots.length > 0) {
    reasons.push("negociacao_incompleta");
    priority = "medium";
  }

  // 7. Ambiguous date
  if (understanding.ambiguityFlags.includes("data_ambigua_sem_mes")) {
    reasons.push("data_ambigua");
    priority = "low";
  }

  // 8. Irritated tone with reputational risk
  if (understanding.sentiment === "hostile" || understanding.sentiment === "distressed") {
    reasons.push("tom_irritado_risco_reputacional");
    priority = "high";
  }

  // 9. Human request
  if (memory.flags.pediuHumano) {
    reasons.push("pedido_humano");
    priority = "high";
  }

  // 10. Negation with negotiation (e.g., "não quero parcela mas talvez desconto")
  if (understanding.ambiguityFlags.includes("negacao_com_negociacao")) {
    reasons.push("negacao_com_negociacao");
    priority = "medium";
  }

  // Only consult if there are actual reasons
  const shouldConsult = reasons.length > 0;

  return { shouldConsult, reasons, priority };
}
