/**
 * RECUPERACRM — Julia Structured Understanding
 * 
 * Produz um entendimento estruturado da mensagem do devedor,
 * separando "entender" de "responder".
 */

import {
  normalizeMessage,
  isContextDependentShortMessage,
  extractMonetaryValue,
  extractDateReference,
  extractInstallments,
} from "./message-normalizer.ts";

export interface StructuredUnderstanding {
  normalizedText: string;
  intent: string;
  confidence: number;       // 0-100
  sentiment: string;
  entities: {
    monetaryValue: number | null;
    dateReference: string | null;
    installments: number | null;
  };
  missingSlots: string[];     // e.g. ["valor", "data", "forma_pagamento"]
  ambiguityFlags: string[];   // reasons for ambiguity
  candidateIntents: string[]; // when multiple intents are plausible
  needsAiReview: boolean;     // whether AI consultation is recommended
}

/**
 * Builds structured understanding from raw message + AI classification.
 */
export function buildUnderstanding(
  rawMessage: string,
  classification: {
    intent: string;
    sentiment: string;
    confidence_score: number;
    receptivity_level?: number;
  },
  context: {
    lastQuestion?: string;
    currentPhase: number;
    identityConfirmed: boolean;
    presentationDone: boolean;
    lastPaymentOffer?: string;
  },
): StructuredUnderstanding {
  const normalizedText = normalizeMessage(rawMessage);
  const isShortContextDep = isContextDependentShortMessage(rawMessage);

  const entities = {
    monetaryValue: extractMonetaryValue(normalizedText),
    dateReference: extractDateReference(normalizedText),
    installments: extractInstallments(normalizedText),
  };

  // Determine missing slots based on phase
  const missingSlots: string[] = [];
  if (context.currentPhase >= 4) {
    if (!entities.monetaryValue && !entities.installments) missingSlots.push("forma_pagamento");
    if (!entities.dateReference && classification.intent === "promise_to_pay") missingSlots.push("data");
  }

  // Detect ambiguity
  const ambiguityFlags: string[] = [];
  const candidateIntents: string[] = [classification.intent];

  if (isShortContextDep) {
    ambiguityFlags.push("resposta_curta_dependente_contexto");
  }

  if (classification.confidence_score < 70) {
    ambiguityFlags.push("baixa_confianca_classificacao");
  }

  // "já paguei" — could be true or confusion
  const lower = normalizedText.toLowerCase();
  if (/já paguei|já pagou|já foi pago/i.test(lower)) {
    ambiguityFlags.push("alega_pagamento_previo");
    if (!candidateIntents.includes("debt_denial")) candidateIntents.push("debt_denial");
  }

  // Ambiguous date
  if (entities.dateReference && /\bdia\s+\d{1,2}\b/.test(normalizedText) && !normalizedText.includes("/")) {
    ambiguityFlags.push("data_ambigua_sem_mes");
  }

  // Multiple possible intents
  if (/desconto|parcela/i.test(lower) && /não|n\b/i.test(lower)) {
    ambiguityFlags.push("negacao_com_negociacao");
    if (!candidateIntents.includes("negotiation_request")) candidateIntents.push("negotiation_request");
  }

  // Contestation
  if (/não devo|não é meu|errado|engano|não reconheço|não conheço/i.test(lower)) {
    ambiguityFlags.push("contestacao_divida");
    if (!candidateIntents.includes("debt_denial")) candidateIntents.push("debt_denial");
  }

  // Calculate if AI review is needed
  const needsAiReview =
    classification.confidence_score < 80 ||
    isShortContextDep ||
    ambiguityFlags.length > 0 ||
    candidateIntents.length > 1;

  return {
    normalizedText,
    intent: classification.intent,
    confidence: classification.confidence_score,
    sentiment: classification.sentiment,
    entities,
    missingSlots,
    ambiguityFlags,
    candidateIntents,
    needsAiReview,
  };
}
