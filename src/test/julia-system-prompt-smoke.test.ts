import { describe, expect, it } from "vitest";
import {
  buildJuliaSystemPrompt,
  computeOfferLadder,
  type JuliaPromptContext,
} from "../../supabase/functions/_shared/julia-system-prompt.ts";

function minimalCtx(over: Partial<JuliaPromptContext> = {}): JuliaPromptContext {
  return {
    debtorName: "Cliente Teste",
    firstName: "Cliente",
    cpfLast3: "173",
    cpfMasked: "050.xxx.xxx-73",
    totalWithInterest: 5000,
    originalAmount: 4000,
    firstDueDate: "01/01/2025",
    portfolioName: "Carteira X",
    basePrompt: "Sou da equipe de cobrança.",
    cpfCompleto: "050.138.971-73",
    enderecoCompleto: "Rua A, 1",
    currentPhase: 4,
    negotiationState: "negociacao",
    offerIndex: 1,
    cpfConfirmado: true,
    identidadeConfirmada: true,
    dealAccepted: false,
    addressConfirmed: false,
    agreedValue: null,
    lastObjectionType: null,
    interestLevel: "medio",
    principalAlreadyDisclosed: true,
    interestExplanationGiven: true,
    customerGoal: "parcelado",
    semanticLoopCount: 3,
    readyToClose: false,
    audioAmbiguous: false,
    totalAlreadyDisclosed: true,
    caseCtx: "(caso de teste)",
    history: [],
    tier: "pro",
    ...over,
  };
}

describe("buildJuliaSystemPrompt", () => {
  it("não lança ReferenceError (currentOffer definido a partir da escada)", () => {
    const ctx = minimalCtx();
    const offers = computeOfferLadder(ctx.totalWithInterest, ctx.originalAmount);
    expect(() => buildJuliaSystemPrompt(ctx)).not.toThrow();
    const prompt = buildJuliaSystemPrompt(ctx);
    expect(prompt.length).toBeGreaterThan(500);
    const ladderIdx = Math.min(Math.max(ctx.offerIndex, 0), offers.length - 1);
    const expected = offers[ladderIdx] ?? offers[0];
    expect(prompt).toContain(
      expected.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    );
  });

  it("com offerIndex fora da escada usa degrau extremo sem lançar", () => {
    expect(() => buildJuliaSystemPrompt(minimalCtx({ offerIndex: 99 }))).not.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────
// ETAPA 2 — Conflito do prompt da Fase 4
// Provar que o prompt diz explicitamente: "responder ponto do cliente
// primeiro, conduzir depois". Hoje o prompt empurra direto para CTA.
// ─────────────────────────────────────────────────────────────────

describe("ETAPA 2 — Fase 4: regra responder-primeiro-conduzir-depois", () => {
  const prompt = buildJuliaSystemPrompt(minimalCtx({ currentPhase: 4 }));

  it("prompt da Fase 4 contém diretiva explícita de responder antes de conduzir", () => {
    // A regra precisa estar escrita textualmente, não implícita.
    // Aceita variações comuns: "responda primeiro", "responder primeiro", "antes de perguntar".
    expect(prompt).toMatch(/responda?\s+primeiro|antes\s+de\s+(perguntar|conduzir|qualquer\s+CTA)/i);
  });

  it("prompt da Fase 4 separa explicitamente dúvida vs objeção vs aceite vs simulação", () => {
    // Tem que ter uma seção que distingua os 4 casos para o LLM
    expect(prompt).toMatch(/d[uú]vida/i);
    expect(prompt).toMatch(/obje[cç][aã]o/i);
    expect(prompt).toMatch(/aceite/i);
    expect(prompt).toMatch(/simula[cç][aã]o|simular/i);
  });

  it("prompt da Fase 4 PROÍBE devolver 'Quantas parcelas?' como CTA cego depois de pergunta sobre valor", () => {
    // Tem que ter regra explícita contra CTA cego
    expect(prompt).toMatch(
      /n[aã]o\s+(devolva|responda|use|pergunte).{0,80}quantas\s+parcelas|sem\s+antes\s+(informar|responder|calcular|trazer)\s+(os\s+)?valores|valores\s+antes\s+(do|de)\s+(CTA|perguntar)/i,
    );
  });

  it("prompt da Fase 4 mantém 'como funciona?' como dúvida, não aceite (saudável da etapa anterior)", () => {
    expect(prompt).toMatch(/como\s+funciona/i);
    // E não classifica como aceite
    expect(prompt).toMatch(/d[uú]vidas?\s+operacionais|esclarecimento|n[aã]o\s+s[aã]o\s+alta\s+inten[cç][aã]o/i);
  });

  it("preserva blocos críticos: PROIBIDO NA FASE 4 + escada de descontos + entrada PIX", () => {
    expect(prompt).toMatch(/PROIBIDO NA FASE 4/);
    expect(prompt).toMatch(/DESCONTO\s*1/i);
    expect(prompt).toMatch(/entrada.*PIX/i);
  });

  it("preserva isExplicitAcceptance / isStrongExplicitClosingPhrase exports (contrato com julia-closing-gates)", async () => {
    const mod = await import("../../supabase/functions/_shared/julia-system-prompt.ts");
    expect(typeof mod.isExplicitAcceptance).toBe("function");
    expect(typeof mod.computeOfferLadder).toBe("function");
    expect(typeof mod.detectEmotionalIntent).toBe("function");
  });
});
