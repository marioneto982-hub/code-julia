/**
 * Lógica pura (sem I/O) para fechamento de acordo → revisão humana.
 * Usada pelo ai-agent (Deno) e coberta por testes (Vitest).
 */

// ─── Idempotency Key ──────────────────────────────────────

export function buildAgreementClosureIdempotencyKey(input: {
  tenantId: string;
  caseId: string;
  webhookMessageId: string | null | undefined;
  aiSessionId: string;
  turn: number;
}): string {
  const msg = (input.webhookMessageId || "").trim();
  const milestone = msg ? `msg:${msg}` : `sess:${input.aiSessionId}:turn:${input.turn}`;
  return `v1:ai-agreement-closure:${input.tenantId}:${input.caseId}:${milestone}`;
}

// ─── Canonical Agreement Terms ────────────────────────────

export interface CanonicalAgreementTerms {
  totalAmount: number;
  entryAmount: number;
  installmentCount: number;
  installmentAmount: number;
  firstInstallmentAmount: number;
  remainingInstallmentAmount: number;
  summaryText: string;
}

/**
 * Extracts negotiated terms from the conversation history.
 * Looks at the LAST confirmed proposal (assistant message with a proposal
 * that was accepted by the user in a subsequent positive confirmation).
 */
export function extractNegotiatedTermsFromHistory(
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>,
): CanonicalAgreementTerms | null {
  // Walk backwards through assistant messages to find the last proposal
  const reversed = [...historyMessages].reverse();

  for (const msg of reversed) {
    if (msg.role !== "assistant") continue;
    const text = msg.content;

    // Pattern: "Nx de R$ Y" (installment proposal)
    const installmentMatch = text.match(/(\d{1,2})\s*x\s+de\s+R\$\s*([\d.,]+)/i);
    // Pattern: "R$ X ... à vista" or "à vista ... R$ X"
    const cashMatch = text.match(/R\$\s*([\d.,]+).*(?:à vista|a vista)/i) ||
      text.match(/(?:à vista|a vista).*R\$\s*([\d.,]+)/i);
    // Pattern: "entrada de R$ X"
    const entryMatch = text.match(/entrada\s+(?:de\s+)?R\$\s*([\d.,]+)/i);

    if (installmentMatch) {
      const count = parseInt(installmentMatch[1]);
      const amount = parseDecimalBR(installmentMatch[2]);
      const entry = entryMatch ? parseDecimalBR(entryMatch[1]) : 0;
      const total = entry + (count * amount);

      return {
        totalAmount: total,
        entryAmount: entry,
        installmentCount: count,
        installmentAmount: amount,
        firstInstallmentAmount: amount,
        remainingInstallmentAmount: amount,
        summaryText: entry > 0
          ? `Entrada R$ ${formatBRLSimple(entry)} + ${count}x de R$ ${formatBRLSimple(amount)}`
          : `${count}x de R$ ${formatBRLSimple(amount)}`,
      };
    }

    if (cashMatch) {
      const total = parseDecimalBR(cashMatch[1]);
      return {
        totalAmount: total,
        entryAmount: total,
        installmentCount: 1,
        installmentAmount: total,
        firstInstallmentAmount: total,
        remainingInstallmentAmount: 0,
        summaryText: `R$ ${formatBRLSimple(total)} à vista`,
      };
    }
  }

  return null;
}

function parseDecimalBR(s: string): number {
  // "1.500,00" → 1500.00 or "500,00" → 500.00 or "87.50" → 87.50
  const cleaned = s.replace(/\s/g, "");
  if (cleaned.includes(",")) {
    // BR format: dots are thousands, comma is decimal
    return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
  }
  return parseFloat(cleaned);
}

function formatBRLSimple(v: number): string {
  return v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Validates that canonical terms are internally consistent.
 * Returns null if valid, or an error message if not.
 */
export function validateAgreementTerms(terms: CanonicalAgreementTerms): string | null {
  if (terms.totalAmount <= 0) return "Valor total do acordo deve ser positivo";
  if (terms.installmentCount < 1) return "Número de parcelas deve ser >= 1";
  if (terms.installmentAmount <= 0) return "Valor da parcela deve ser positivo";
  if (terms.entryAmount < 0) return "Valor de entrada não pode ser negativo";

  // Consistency: entry + (installments * amount) should ≈ total
  const computed = terms.entryAmount + (terms.installmentCount * terms.installmentAmount);
  const tolerance = Math.max(1, terms.totalAmount * 0.02); // 2% tolerance for rounding
  if (Math.abs(computed - terms.totalAmount) > tolerance) {
    return `Inconsistência: entrada(${terms.entryAmount}) + ${terms.installmentCount}x${terms.installmentAmount} = ${computed}, mas total = ${terms.totalAmount}`;
  }

  return null;
}

// ─── Eligibility ──────────────────────────────────────────

export interface ClosureEligibilityContext {
  presentationDone: boolean;
  positiveConfirmation: boolean;
  classificationIntent: string;
  phasePhase: number;
  persistedPhase: number;
  lastAssistantContent: string;
  // NEW gates
  addressConfirmed: boolean;
  emailConfirmed: boolean;
  negotiatedTerms: CanonicalAgreementTerms | null;
}

/** Detecta proposta / confirmação de valores na última fala da assistente. */
export function lastAssistantShowsNegotiationClosure(lastAssistant: string): boolean {
  if (!lastAssistant) return false;
  return /\d+x de R\$|parcela|à vista|parcelamento|o que acha|toparia|aceita|funciona|ficaria/i.test(lastAssistant) ||
    /ficamos com|está correto|esta correto|parcela|à vista|a vista/i.test(lastAssistant);
}

export function isEligibleForAgreementClosureReview(ctx: ClosureEligibilityContext): boolean {
  if (!ctx.presentationDone) return false;
  if (!ctx.positiveConfirmation) return false;
  if (ctx.classificationIntent !== "acceptance" && ctx.classificationIntent !== "payment_intent_high") {
    return false;
  }
  if (ctx.phasePhase < 4 && ctx.persistedPhase < 4) return false;
  const phaseOk = ctx.phasePhase >= 5 || ctx.persistedPhase >= 5;
  if (!phaseOk && !lastAssistantShowsNegotiationClosure(ctx.lastAssistantContent)) return false;

  // HARD GATES — new requirements
  if (!ctx.addressConfirmed) return false;
  if (!ctx.emailConfirmed) return false;
  if (!ctx.negotiatedTerms) return false;
  const termsError = validateAgreementTerms(ctx.negotiatedTerms);
  if (termsError) return false;

  return true;
}

/** Status de signed_agreements que bloqueiam novo pedido de revisão pelo mesmo caso. */
export const BLOCKING_SIGNED_AGREEMENT_STATUSES = [
  "aguardando_revisao",
  "gerando",
  "enviado_assinatura",
  "assinado",
  "aprovado",
] as const;

export function canSendAgreementToZapSignStatus(status: string): boolean {
  return status === "aguardando_revisao" || status === "aprovado";
}
