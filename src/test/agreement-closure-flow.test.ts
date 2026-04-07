/**
 * Contratos do fluxo IA → evento persistido → signed_agreements (fila humana).
 * E2E real exige Supabase; aqui validamos lógica pura + constantes usadas pelo app.
 */
import { describe, it, expect } from "vitest";
import {
  BLOCKING_SIGNED_AGREEMENT_STATUSES,
  buildAgreementClosureIdempotencyKey,
  canSendAgreementToZapSignStatus,
  isEligibleForAgreementClosureReview,
  lastAssistantShowsNegotiationClosure,
  extractNegotiatedTermsFromHistory,
  validateAgreementTerms,
} from "../../supabase/functions/_shared/agreement-closure-logic.ts";
import { PENDING_AGREEMENT_REVIEW_STATUS } from "@/constants/agreement-review";

const validTerms = {
  totalAmount: 1200,
  entryAmount: 150,
  installmentCount: 12,
  installmentAmount: 87.50,
  firstInstallmentAmount: 87.50,
  remainingInstallmentAmount: 87.50,
  summaryText: "Entrada R$ 150,00 + 12x de R$ 87,50",
};

const baseEligibility = {
  presentationDone: true,
  positiveConfirmation: true,
  classificationIntent: "acceptance" as const,
  phasePhase: 5,
  persistedPhase: 5,
  lastAssistantContent: "Perfeito! Ficamos com 12x de R$ 87,50. Está correto?",
  addressConfirmed: true,
  emailConfirmed: true,
  negotiatedTerms: validTerms,
};

describe("agreement closure flow (IA → revisão humana)", () => {
  // ── Caso A: termos financeiros extraídos corretamente ──
  it("caso A: cliente fecha entrada 150 + 12x87,50 → extrai termos exatos", () => {
    const history = [
      { role: "assistant" as const, content: "Posso te oferecer entrada de R$ 150,00 + 12x de R$ 87,50. O que acha?" },
      { role: "user" as const, content: "pode ser, aceito" },
    ];
    const terms = extractNegotiatedTermsFromHistory(history);
    expect(terms).not.toBeNull();
    expect(terms!.entryAmount).toBe(150);
    expect(terms!.installmentCount).toBe(12);
    expect(terms!.installmentAmount).toBe(87.50);
    expect(terms!.totalAmount).toBe(150 + 12 * 87.50);
  });

  // ── Caso B: endereço não confirmado → acordo não é gerado ──
  it("caso B: endereço não confirmado → elegibilidade bloqueada", () => {
    expect(isEligibleForAgreementClosureReview({
      ...baseEligibility,
      addressConfirmed: false,
    })).toBe(false);
  });

  // ── Caso C: sem email → elegibilidade bloqueada ──
  it("caso C: email não confirmado → elegibilidade bloqueada", () => {
    expect(isEligibleForAgreementClosureReview({
      ...baseEligibility,
      emailConfirmed: false,
    })).toBe(false);
  });

  // ── Caso D: sem termos negociados → elegibilidade bloqueada ──
  it("caso D: sem termos negociados → elegibilidade bloqueada", () => {
    expect(isEligibleForAgreementClosureReview({
      ...baseEligibility,
      negotiatedTerms: null,
    })).toBe(false);
  });

  // ── Caso E: acordo inconsistente → validação falha ──
  it("caso E: acordo inconsistente (entrada + parcelas ≠ total) → bloqueado", () => {
    const badTerms = { ...validTerms, totalAmount: 9999 };
    expect(validateAgreementTerms(badTerms)).not.toBeNull();
    expect(isEligibleForAgreementClosureReview({
      ...baseEligibility,
      negotiatedTerms: badTerms,
    })).toBe(false);
  });

  // ── Caso F: termos consistentes passam validação ──
  it("caso F: termos consistentes passam validação", () => {
    expect(validateAgreementTerms(validTerms)).toBeNull();
  });

  // ── Caso G: tudo OK → elegível ──
  it("caso G: todos gates OK → elegível para closure review", () => {
    expect(isEligibleForAgreementClosureReview(baseEligibility)).toBe(true);
  });

  // ── Extração à vista ──
  it("extração: à vista R$ 1.500 → 1 parcela, total correto", () => {
    const history = [
      { role: "assistant" as const, content: "Ficamos com R$ 1.500,00 à vista. Está correto?" },
      { role: "user" as const, content: "sim" },
    ];
    const terms = extractNegotiatedTermsFromHistory(history);
    expect(terms).not.toBeNull();
    expect(terms!.installmentCount).toBe(1);
    expect(terms!.totalAmount).toBe(1500);
    expect(terms!.entryAmount).toBe(1500);
  });

  // ── Deduplicação ──
  it("dedup: mesma mensagem webhook → mesma idempotency_key", () => {
    const input = {
      tenantId: "t1",
      caseId: "c1",
      webhookMessageId: "zapi-msg-abc",
      aiSessionId: "sess-1",
      turn: 9,
    };
    const a = buildAgreementClosureIdempotencyKey(input);
    const b = buildAgreementClosureIdempotencyKey({ ...input, turn: 99 });
    expect(a).toBe(b);
  });

  // ── ZapSign gate ──
  it("zapsign gate: só libera aguardando_revisao e aprovado", () => {
    expect(canSendAgreementToZapSignStatus("aguardando_revisao")).toBe(true);
    expect(canSendAgreementToZapSignStatus("aprovado")).toBe(true);
    expect(canSendAgreementToZapSignStatus("rascunho")).toBe(false);
    expect(canSendAgreementToZapSignStatus("gerando")).toBe(false);
    expect(canSendAgreementToZapSignStatus("assinado")).toBe(false);
    expect(canSendAgreementToZapSignStatus("enviado_assinatura")).toBe(false);
    expect(canSendAgreementToZapSignStatus("recusado")).toBe(false);
  });

  // ── KPI constante ──
  it("KPI: constante alinhada com backend", () => {
    expect(PENDING_AGREEMENT_REVIEW_STATUS).toBe("aguardando_revisao");
    expect(BLOCKING_SIGNED_AGREEMENT_STATUSES).toContain(PENDING_AGREEMENT_REVIEW_STATUS);
  });
});
