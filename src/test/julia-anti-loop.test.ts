/**
 * ETAPA 3 — Anti-loop e recondução inteligente
 *
 * Reproduz o loop antes da correção:
 * - Cliente pergunta valor → Júlia devolveu CTA sem número
 * - Cliente pergunta de novo → Júlia volta a devolver o mesmo CTA
 *
 * O gate detectStuckRecondution deve sinalizar esse caso para que o caller
 * (ai-agent) substitua a resposta por uma que traga números de fato.
 */
import { describe, expect, it } from "vitest";
import { detectStuckRecondution } from "@supabase-shared/julia-memory.ts";

describe("ETAPA 3 — detectStuckRecondution (loop com CTA cego)", () => {
  it("LOOP: cliente pergunta valor de parcela e resposta proposta repete 'Quantas parcelas?' sem número", () => {
    const stuck = detectStuckRecondution({
      userMessage: "quanto fica as parcelas?",
      proposedResponse: "Quantas parcelas ficam boas para você?",
      lastAssistantMessage: "Quantas parcelas ficam boas para você?",
    });
    expect(stuck).toBe(true);
  });

  it("LOOP: cliente pergunta valor e resposta anterior também não trouxe número", () => {
    const stuck = detectStuckRecondution({
      userMessage: "qual valor da parcela?",
      proposedResponse: "Você gostaria de quantas parcelas?",
      lastAssistantMessage: "Como você prefere parcelar?",
    });
    expect(stuck).toBe(true);
  });

  it("LOOP: cliente pediu opções e a resposta proposta é um CTA cego", () => {
    const stuck = detectStuckRecondution({
      userMessage: "me manda as opções",
      proposedResponse: "Quantas parcelas você gostaria de escolher?",
      lastAssistantMessage: "Quantas parcelas?",
    });
    expect(stuck).toBe(true);
  });

  it("LOOP: cliente pediu valor com objeção e resposta volta a perguntar", () => {
    const stuck = detectStuckRecondution({
      userMessage: "tá caro, quanto fica em 10x?",
      proposedResponse: "Quantas parcelas ficam boas para você?",
      lastAssistantMessage: "Quantas parcelas ficam boas para você?",
    });
    expect(stuck).toBe(true);
  });

  it("NÃO loop: resposta proposta TRAZ números (entrada R$ + Nx de R$)", () => {
    const stuck = detectStuckRecondution({
      userMessage: "quanto fica as parcelas?",
      proposedResponse:
        "Entrada de R$ 120,00 via PIX e o restante parcelado:\n• 5x de R$ 216,00\nQual número fica melhor?",
      lastAssistantMessage: "Quantas parcelas ficam boas para você?",
    });
    expect(stuck).toBe(false);
  });

  it("NÃO loop: cliente fez pergunta NÃO-financeira (recondução continua válida)", () => {
    const stuck = detectStuckRecondution({
      userMessage: "tá",
      proposedResponse: "Quantas parcelas ficam boas para você?",
      lastAssistantMessage: "Para regularizar precisamos de uma entrada de R$ 100.",
    });
    expect(stuck).toBe(false);
  });

  it("NÃO loop: resposta anterior já trouxe número (não está num ciclo cego)", () => {
    const stuck = detectStuckRecondution({
      userMessage: "ok",
      proposedResponse: "Quantas parcelas ficam boas?",
      lastAssistantMessage:
        "Entrada de R$ 200,00 via PIX. Quantas parcelas ficam boas para você?",
    });
    expect(stuck).toBe(false);
  });

  it("NÃO loop: cliente aceitou explicitamente, não é pergunta nova", () => {
    const stuck = detectStuckRecondution({
      userMessage: "fechado",
      proposedResponse: "Quantas parcelas ficam boas?",
      lastAssistantMessage: "Quantas parcelas ficam boas?",
    });
    expect(stuck).toBe(false);
  });

  it("NÃO loop: cliente pergunta operacional 'como funciona?' (dúvida, não pedido de valor)", () => {
    const stuck = detectStuckRecondution({
      userMessage: "como funciona?",
      proposedResponse: "Quantas parcelas ficam boas?",
      lastAssistantMessage: "Quantas parcelas ficam boas?",
    });
    expect(stuck).toBe(false);
  });

  it("Trava de ouro: pergunta de valor financeiro NUNCA pode ser respondida com CTA sem R$ no ciclo", () => {
    // Mesmo sem lastAssistantMessage, se o usuário pergunta valor e a resposta proposta
    // é só pergunta sem R$, é loop em potencial.
    const stuck = detectStuckRecondution({
      userMessage: "quanto fica em 10x?",
      proposedResponse: "Quantas parcelas você gostaria?",
      lastAssistantMessage: null,
    });
    expect(stuck).toBe(true);
  });

  it("contador: turnos consecutivos com cliente reformulando pergunta de valor → continua sinalizando loop", () => {
    // Simula um histórico em que Júlia já devolveu CTA cego 2 vezes
    const stuck = detectStuckRecondution({
      userMessage: "ué, mas e o valor das parcelas?",
      proposedResponse: "Você prefere quantas parcelas?",
      lastAssistantMessage: "Quantas parcelas ficam boas para você?",
    });
    expect(stuck).toBe(true);
  });
});
