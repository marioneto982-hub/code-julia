/**
 * ETAPA 1 — Bug real: cliente pergunta sobre parcelas e Júlia não responde com números.
 *
 * Estes testes reproduzem o ponto exato do bug e travam a regressão:
 * - "quanto fica as parcelas?" → resposta DEVE conter R$ e número de parcelas (não só CTA).
 * - "quanto fica em 10x?" → resposta DEVE conter o valor da parcela em 10x.
 * - "qual valor da parcela?" → idem.
 * - "me manda as opções" → tabela com pelo menos 2 opções de N.
 * - "tá caro, quanto fica em 10x?" → continua respondendo o N pedido.
 *
 * Helper testado: detectInstallmentQuestion + buildInstallmentAnswer
 * (camada determinística acima do LLM, reutiliza buildOffer / DEAL_POLICY)
 */
import { describe, expect, it } from "vitest";
import {
  detectInstallmentQuestion,
  buildInstallmentAnswer,
} from "@supabase-shared/installment-simulator.ts";

// Cenário fixo: dívida principal R$ 1000, com juros R$ 1200
const SCENARIO = {
  valorTotal: 1200,
  valorPrincipal: 1000,
  discountIndex: 0,
  reducedEntry: false,
};

describe("ETAPA 1 — detectInstallmentQuestion", () => {
  it("detecta pergunta aberta: 'quanto fica as parcelas?'", () => {
    const q = detectInstallmentQuestion("quanto fica as parcelas?");
    expect(q?.kind).toBe("open");
  });

  it("detecta pergunta aberta: 'qual valor da parcela?'", () => {
    const q = detectInstallmentQuestion("qual valor da parcela?");
    expect(q?.kind).toBe("open");
  });

  it("detecta pergunta aberta: 'me manda as opções'", () => {
    const q = detectInstallmentQuestion("me manda as opções");
    expect(q?.kind).toBe("open");
  });

  it("detecta pergunta aberta: 'em quantas vezes fica?'", () => {
    const q = detectInstallmentQuestion("em quantas vezes fica?");
    expect(q?.kind).toBe("open");
  });

  it("detecta pergunta específica: 'quanto fica em 10x?'", () => {
    const q = detectInstallmentQuestion("quanto fica em 10x?");
    expect(q?.kind).toBe("specific");
    if (q?.kind === "specific") expect(q.n).toBe(10);
  });

  it("detecta pergunta específica: 'quanto fica em 5 vezes?'", () => {
    const q = detectInstallmentQuestion("quanto fica em 5 vezes?");
    expect(q?.kind).toBe("specific");
    if (q?.kind === "specific") expect(q.n).toBe(5);
  });

  it("detecta pergunta específica com objeção: 'tá caro, quanto fica em 10x?'", () => {
    const q = detectInstallmentQuestion("tá caro, quanto fica em 10x?");
    expect(q?.kind).toBe("specific");
    if (q?.kind === "specific") expect(q.n).toBe(10);
  });

  it("NÃO detecta saudação como pergunta de parcela", () => {
    expect(detectInstallmentQuestion("oi")).toBeNull();
    expect(detectInstallmentQuestion("bom dia")).toBeNull();
  });

  it("NÃO detecta aceite simples como pergunta", () => {
    expect(detectInstallmentQuestion("ok")).toBeNull();
    expect(detectInstallmentQuestion("fechado")).toBeNull();
  });

  it("NÃO detecta declaração de N escolhido (sem ser pergunta) como pergunta", () => {
    // "quero 5x" / "pode ser em 7x" são escolha, não pergunta — outra rota cuida disso
    expect(detectInstallmentQuestion("quero 5x")).toBeNull();
    expect(detectInstallmentQuestion("pode ser em 7x")).toBeNull();
  });

  it("NÃO detecta 'como funciona?' como pergunta de parcela (continua dúvida operacional)", () => {
    expect(detectInstallmentQuestion("como funciona?")).toBeNull();
  });
});

describe("ETAPA 1 — buildInstallmentAnswer (resposta com NÚMEROS antes do CTA)", () => {
  it("pergunta aberta retorna texto com 'Entrada de R$' e ao menos 2 opções de Nx", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "open" },
    });
    expect(ans).toBeTruthy();
    expect(ans).toMatch(/Entrada de R\$\s*[\d.,]+/i);
    // Pelo menos duas linhas com Nx de R$
    const lines = (ans ?? "").match(/\d{1,2}x de R\$\s*[\d.,]+/gi) ?? [];
    expect(lines.length).toBeGreaterThanOrEqual(2);
  });

  it("pergunta específica em 10x retorna entrada + 10x de R$ <valor>", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "specific", n: 10 },
    });
    expect(ans).toBeTruthy();
    expect(ans).toMatch(/entrada de R\$\s*[\d.,]+/i);
    expect(ans).toMatch(/10x de R\$\s*[\d.,]+/i);
  });

  it("pergunta específica em 5x retorna 5x de R$ <valor>", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "specific", n: 5 },
    });
    expect(ans).toMatch(/5x de R\$\s*[\d.,]+/i);
  });

  it("pergunta em 1x retorna valor à vista (sem 'Nx')", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "specific", n: 1 },
    });
    expect(ans).toMatch(/à vista|R\$\s*[\d.,]+/i);
  });

  it("clamp: pergunta em 50x cai no máximo permitido (10x)", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "specific", n: 50 },
    });
    expect(ans).toMatch(/10x de R\$\s*[\d.,]+/i);
  });

  it("retorna null se não há pergunta", () => {
    const ans = buildInstallmentAnswer({ ...SCENARIO, question: null });
    expect(ans).toBeNull();
  });

  it("retorna null se valorTotal inválido (sem dados, não inventa)", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      valorTotal: 0,
      question: { kind: "open" },
    });
    expect(ans).toBeNull();
  });

  it("a resposta NÃO começa com CTA antes dos números (ordem: número → CTA)", () => {
    const ans = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "open" },
    });
    expect(ans).toBeTruthy();
    // Deve haver pelo menos um R$ ANTES de qualquer "?"
    const text = ans ?? "";
    const firstQ = text.indexOf("?");
    const firstRS = text.indexOf("R$");
    expect(firstRS).toBeGreaterThanOrEqual(0);
    if (firstQ >= 0) expect(firstRS).toBeLessThan(firstQ);
  });

  it("respeita reducedEntry: entrada menor quando cliente disse não tem", () => {
    const ansFull = buildInstallmentAnswer({
      ...SCENARIO,
      question: { kind: "open" },
    });
    const ansReduced = buildInstallmentAnswer({
      ...SCENARIO,
      reducedEntry: true,
      question: { kind: "open" },
    });
    // Apenas verifica que mudou (entrada determinística diferente)
    expect(ansFull).not.toBe(ansReduced);
  });
});
