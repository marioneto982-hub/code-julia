/**
 * RECUPERACRM — Julia Safe Fallback
 * 
 * Respostas de fallback seguras quando Julia não tem certeza
 * de como responder e a consulta IA falhou ou continuou ambígua.
 * 
 * Princípios:
 * - Uma pergunta objetiva
 * - Ou handoff
 * - Nunca improvisar
 */

import type { ShortTermMemory } from "./julia-memory.ts";

export interface FallbackResult {
  response: string;
  action: "clarification" | "handoff" | "acknowledge";
}

/**
 * Generates a safe fallback response based on conversation context.
 * Used when:
 * - AI consultation failed
 * - Understanding remains ambiguous after consultation
 * - No safe direct response is possible
 */
export function getSafeFallback(
  memory: ShortTermMemory,
  context: {
    currentPhase: number;
    firstName: string;
    ambiguityFlags: string[];
  },
): FallbackResult {
  // Priority 1: Client claims already paid → acknowledge and don't continue billing
  if (memory.flags.jaPagou) {
    return {
      response: `Entendi, ${context.firstName}. Vou verificar essa informação de pagamento e te retorno em breve, tá bom?`,
      action: "acknowledge",
    };
  }

  // Priority 2: Client requested human → reduce friction
  if (memory.flags.pediuHumano) {
    return {
      response: `Claro, ${context.firstName}! Vou te encaminhar para um dos nossos atendentes agora.`,
      action: "handoff",
    };
  }

  // Priority 3: Debt contestation → don't insist
  if (memory.flags.contestouDivida) {
    return {
      response: `Entendo, ${context.firstName}. Pode me dizer mais sobre o que não confere pra eu verificar aqui?`,
      action: "clarification",
    };
  }

  // Priority 4: Hardship (unemployment/illness) → empathy first
  if (memory.flags.informouDesemprego || memory.flags.informouDoenca) {
    return {
      response: `Sinto muito por essa situação, ${context.firstName}. Vou ver a melhor forma de te ajudar, tá?`,
      action: "acknowledge",
    };
  }

  // Priority 5: Phase-specific fallbacks
  if (context.currentPhase <= 2) {
    return {
      response: `Desculpa, ${context.firstName}, não entendi bem. Pode me explicar de outra forma?`,
      action: "clarification",
    };
  }

  if (context.currentPhase === 3 || context.currentPhase === 4) {
    // In negotiation phases, ask a specific clarifying question
    if (context.ambiguityFlags.includes("data_ambigua_sem_mes")) {
      return {
        response: `${context.firstName}, a data que você mencionou é desse mês ou do próximo?`,
        action: "clarification",
      };
    }
    return {
      response: `${context.firstName}, me conta melhor o que você gostaria de combinar?`,
      action: "clarification",
    };
  }

  // Phase 5 (closing)
  return {
    response: `${context.firstName}, pode me explicar melhor? Quero ter certeza que está tudo certo.`,
    action: "clarification",
  };
}

/**
 * Checks if a consultation result indicates the response should still be a fallback.
 */
export function shouldUseFallback(
  consultSuccess: boolean,
  adjustedConfidence?: number,
): boolean {
  if (!consultSuccess) return true;
  if (adjustedConfidence !== undefined && adjustedConfidence < 50) return true;
  return false;
}
