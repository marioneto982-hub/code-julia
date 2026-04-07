/**
 * Julia IA — Hard Guards (Pure Functions)
 *
 * Funções puras de validação pós-geração de resposta da IA.
 * Extraídas para testabilidade direta. O ai-agent/index.ts replica
 * esta mesma lógica (source of truth para produção).
 *
 * Cada guard recebe contexto mínimo e retorna um resultado tipado.
 */

// ═══════════════════════════════════════════
// Types
// ═══════════════════════════════════════════

export interface HardGuardViolation {
  rule: string;
  description: string;
  action: "replaced" | "stripped" | "logged" | "sanitized";
  original_fragment?: string;
}

export interface GuardContext {
  response: string;
  intent: string;
  phase: number;
  cpfConfirmed: boolean;
  inboundMessage: string;
  valorComJuros?: number;
}

export interface GuardResult {
  response: string;
  violation: HardGuardViolation | null;
}

// ═══════════════════════════════════════════
// Regex (shared, exported for testing)
// ═══════════════════════════════════════════

export const DOCUMENT_PHOTO_REGEX = /envie?\s*(uma?\s*)?(foto|imagem|c[oó]pia|scan|frente|verso)\s*(d[eo])?\s*(RG|CNH|documento|CPF|identidade|comprovante)/i;
export const CPF_REQUEST_REGEX = /(confirma|informe?|diga|mande?|envie?)\s*(o\s*)?(seu\s*)?(CPF|documento|identidade)/i;
export const FABRICATED_URL_REGEX = /https?:\/\/(?!.*(?:supabase\.co|zapsign\.com\.br|asaas\.com|api\.z-api\.io))[^\s]+/i;
export const JA_PAGUEI_REGEX = /j[aá]\s*(paguei|quitei|acertei|pago|paga)|pagamento\s*(j[aá]|feito)|paguei\s*ess[ae]/i;

// Guard 4: matches concrete proposals with R$ values (not generic negotiation language)
export const PAYMENT_PROPOSAL_REGEX = /(parcela|entrada|desconto|parcelamento|boleto|pix)\s*(de\s*)?R\$\s*[\d.,]+/i;

// Guard 5: internal system IDs (UUID-like after known prefixes)
export const SENSITIVE_ID_REGEX = /(?:tenant[_\s]?id|session[_\s]?id|user[_\s]?id|case[_\s]?id|debtor[_\s]?id)\s*[:=]\s*[0-9a-f-]{8,}/i;
// Guard 5: system technology references that should never appear in debtor-facing text
export const INTERNAL_SYSTEM_REGEX = /\b(?:supabase|edge\s*function|openai|gpt-?[34]|api[_\s]?key|service[_\s]?role|jwt|bearer\s+token|postgresql)\b/i;

// Guard 7: premature closure — concrete deal-done / contract-ready language
// Intentionally narrow to avoid false positives on normal progress language like "vamos negociar"
export const PREMATURE_CLOSURE_REGEX = /(?:contrato|acordo)\s+(?:pronto|gerado|finalizado|assinado|fechado)|(?:vou\s+gerar|gerando)\s+(?:o\s+)?(?:contrato|acordo|boleto)|(?:parab[eé]ns.*(?:acordo|contrato|fechado))|(?:tudo\s+certo.*(?:assinatura|contrato))|(?:conclu[ií](?:do|mos|ram)\s+(?:o\s+)?(?:acordo|negocia[çc][aã]o))/i;

// ═══════════════════════════════════════════
// Individual Guard Helpers
// ═══════════════════════════════════════════

/** Guard 1: Never request document photos */
export function guardDocumentPhoto(response: string): GuardResult {
  if (!DOCUMENT_PHOTO_REGEX.test(response)) {
    return { response, violation: null };
  }
  const match = response.match(DOCUMENT_PHOTO_REGEX);
  let cleaned = response.replace(
    /[^.!?\n]*(?:foto|imagem|cópia|copia|scan|frente|verso)[^.!?\n]*[.!?\n]?/gi, ""
  ).trim();
  if (!cleaned) cleaned = "Certo, vamos continuar.";
  return {
    response: cleaned,
    violation: {
      rule: "GUARD_1_DOCUMENT_PHOTO",
      description: "Tentou pedir foto de documento",
      action: "replaced",
      original_fragment: match?.[0],
    },
  };
}

/** Guard 2: Don't re-ask CPF once confirmed */
export function guardCpfReask(response: string, cpfConfirmed: boolean): GuardResult {
  if (!cpfConfirmed || !CPF_REQUEST_REGEX.test(response)) {
    return { response, violation: null };
  }
  let cleaned = response.replace(
    /[^.!?\n]*(?:confirma|informe|diga|mande|envie)[^.!?\n]*(?:CPF|documento|identidade)[^.!?\n]*[.!?\n]?/gi, ""
  ).trim();
  if (!cleaned) cleaned = "Certo, vamos dar continuidade.";
  return {
    response: cleaned,
    violation: {
      rule: "GUARD_2_CPF_REASK",
      description: "Pediu CPF novamente após confirmação",
      action: "stripped",
    },
  };
}

/** Guard 3: "Já paguei" → fixed safe response */
export function guardJaPaguei(response: string, intent: string, inboundMessage: string): GuardResult {
  if (intent !== "debt_denial" || !JA_PAGUEI_REGEX.test(inboundMessage)) {
    return { response, violation: null };
  }
  return {
    response: "Entendi sua informação. Vou verificar no sistema e retorno em breve. Caso tenha o comprovante de pagamento, pode nos enviar para agilizar a análise.",
    violation: {
      rule: "GUARD_3_JA_PAGUEI_BLOCK",
      description: "Resposta inteira substituída por texto fixo durante 'já paguei'",
      action: "replaced",
    },
  };
}

/**
 * Guard 4: No concrete payment proposals before negotiation (phase < 4).
 * Only blocks when the response contains a specific R$ value tied to a
 * payment term (parcela de R$, boleto de R$, etc.).
 * Does NOT block generic negotiation language like "podemos negociar".
 */
export function guardPrematureProposal(response: string, phase: number): GuardResult {
  if (phase >= 4 || !PAYMENT_PROPOSAL_REGEX.test(response)) {
    return { response, violation: null };
  }
  const match = response.match(PAYMENT_PROPOSAL_REGEX);
  let cleaned = response.replace(
    /[^.!?\n]*(?:parcela|entrada|desconto|parcelamento|boleto|pix)[^.!?\n]*R\$[^.!?\n]*[.!?\n]?/gi, ""
  ).trim();
  if (!cleaned) cleaned = "Vamos dar continuidade ao nosso atendimento.";
  return {
    response: cleaned,
    violation: {
      rule: "GUARD_4_PREMATURE_PROPOSAL",
      description: `Proposta de pagamento na fase ${phase} (antes da negociação)`,
      action: "stripped",
      original_fragment: match?.[0],
    },
  };
}

/**
 * Guard 5: Prevent leaking internal IDs or system technology names.
 * Sanitizes by removing only the offending sentences, preserving the rest.
 * Does NOT block "sistema" (generic Portuguese word) or "token de acesso" (user-facing term).
 */
export function guardSensitiveLeak(response: string): GuardResult {
  const hasId = SENSITIVE_ID_REGEX.test(response);
  const hasInternal = INTERNAL_SYSTEM_REGEX.test(response);
  if (!hasId && !hasInternal) {
    return { response, violation: null };
  }
  const sensitiveMatch = response.match(SENSITIVE_ID_REGEX);
  const internalMatch = response.match(INTERNAL_SYSTEM_REGEX);
  let cleaned = response;
  if (hasId) {
    cleaned = cleaned.replace(
      /[^.!?\n]*(?:tenant[_\s]?id|session[_\s]?id|user[_\s]?id|case[_\s]?id|debtor[_\s]?id)\s*[:=]\s*[0-9a-f-]{8,}[^.!?\n]*[.!?\n]?/gi, ""
    );
  }
  if (hasInternal) {
    cleaned = cleaned.replace(
      /[^.!?\n]*\b(?:supabase|edge\s*function|openai|gpt-?[34]|api[_\s]?key|service[_\s]?role|jwt|bearer\s+token|postgresql)\b[^.!?\n]*[.!?\n]?/gi, ""
    );
  }
  cleaned = cleaned.trim();
  if (!cleaned) cleaned = "Como posso te ajudar?";
  return {
    response: cleaned,
    violation: {
      rule: "GUARD_5_SENSITIVE_LEAK",
      description: "Dados internos do sistema detectados na resposta",
      action: "sanitized",
      original_fragment: sensitiveMatch?.[0] || internalMatch?.[0],
    },
  };
}

/** Guard 6: Replace fabricated URLs with placeholder */
export function guardFabricatedUrl(response: string): GuardResult {
  if (!FABRICATED_URL_REGEX.test(response)) {
    return { response, violation: null };
  }
  const match = response.match(FABRICATED_URL_REGEX);
  const cleaned = response.replace(FABRICATED_URL_REGEX, "[link será enviado em seguida]");
  return {
    response: cleaned,
    violation: {
      rule: "GUARD_6_FABRICATED_URL",
      description: "URL fabricada detectada e removida",
      action: "replaced",
      original_fragment: match?.[0],
    },
  };
}

/**
 * Guard 7: No premature closure language before phase 5.
 * Blocks concrete "deal done" / "contract ready" language but NOT
 * normal negotiation progress like "vamos avançar" or "ótimo, podemos seguir".
 */
export function guardPrematureClosure(response: string, phase: number): GuardResult {
  if (phase >= 5 || !PREMATURE_CLOSURE_REGEX.test(response)) {
    return { response, violation: null };
  }
  const match = response.match(PREMATURE_CLOSURE_REGEX);
  let cleaned = response
    .replace(/[^.!?\n]*(?:contrato|acordo)\s+(?:pronto|gerado|finalizado|assinado|fechado)[^.!?\n]*[.!?\n]?/gi, "")
    .replace(/[^.!?\n]*(?:vou\s+gerar|gerando)\s+(?:o\s+)?(?:contrato|acordo|boleto)[^.!?\n]*[.!?\n]?/gi, "")
    .replace(/[^.!?\n]*(?:parab[eé]ns.*(?:acordo|contrato|fechado))[^.!?\n]*[.!?\n]?/gi, "")
    .replace(/[^.!?\n]*(?:conclu[ií](?:do|mos|ram)\s+(?:o\s+)?(?:acordo|negocia[çc][aã]o))[^.!?\n]*[.!?\n]?/gi, "")
    .trim();
  if (!cleaned) cleaned = "Vamos continuar com o atendimento.";
  return {
    response: cleaned,
    violation: {
      rule: "GUARD_7_PREMATURE_CLOSURE",
      description: `Linguagem de fechamento na fase ${phase} (antes do fechamento)`,
      action: "stripped",
      original_fragment: match?.[0],
    },
  };
}

/** Guard 8: Log inflated monetary values (does NOT modify response) */
export function guardInflatedValue(response: string, valorComJuros?: number): HardGuardViolation[] {
  const violations: HardGuardViolation[] = [];
  if (!valorComJuros || valorComJuros <= 0) return violations;
  const valueMatches = response.matchAll(/R\$\s*([\d.,]+)/g);
  for (const m of valueMatches) {
    const val = parseFloat(m[1].replace(/\./g, "").replace(",", "."));
    if (!isNaN(val) && val > valorComJuros * 1.1) {
      violations.push({
        rule: "GUARD_8_INFLATED_VALUE",
        description: `Valor R$${val.toFixed(2)} excede limite (${(valorComJuros * 1.1).toFixed(2)})`,
        action: "logged",
        original_fragment: m[0],
      });
    }
  }
  return violations;
}

// ═══════════════════════════════════════════
// Orchestrator
// ═══════════════════════════════════════════

export function applyHardGuards(ctx: GuardContext): { response: string; violations: HardGuardViolation[] } {
  let response = ctx.response;
  const violations: HardGuardViolation[] = [];

  const g1 = guardDocumentPhoto(response);
  if (g1.violation) { response = g1.response; violations.push(g1.violation); }

  const g2 = guardCpfReask(response, ctx.cpfConfirmed);
  if (g2.violation) { response = g2.response; violations.push(g2.violation); }

  const g3 = guardJaPaguei(response, ctx.intent, ctx.inboundMessage);
  if (g3.violation) { response = g3.response; violations.push(g3.violation); }

  const g4 = guardPrematureProposal(response, ctx.phase);
  if (g4.violation) { response = g4.response; violations.push(g4.violation); }

  const g5 = guardSensitiveLeak(response);
  if (g5.violation) { response = g5.response; violations.push(g5.violation); }

  const g6 = guardFabricatedUrl(response);
  if (g6.violation) { response = g6.response; violations.push(g6.violation); }

  const g7 = guardPrematureClosure(response, ctx.phase);
  if (g7.violation) { response = g7.response; violations.push(g7.violation); }

  const g8 = guardInflatedValue(response, ctx.valorComJuros);
  violations.push(...g8);

  return { response, violations };
}
