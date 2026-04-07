/**
 * RECUPERACRM — Installment Simulator (ETAPA 1)
 *
 * Camada determinística acima do LLM para perguntas financeiras sobre parcelas.
 * Quando o cliente pergunta "quanto fica as parcelas?" ou "em 10x?" a resposta
 * tem que sair com NÚMEROS antes de qualquer CTA. Reutiliza buildOffer/DEAL_POLICY
 * para não duplicar regra de negócio.
 *
 * Uso típico no ai-agent (Fase 4):
 *   const q = detectInstallmentQuestion(userMessage);
 *   if (q) {
 *     const answer = buildInstallmentAnswer({ valorTotal, valorPrincipal,
 *       discountIndex, reducedEntry, question: q });
 *     if (answer) finalResponse = answer; // bypass LLM
 *   }
 */

import { buildOffer, getMaxParcelas } from "./deal-policy.ts";

export type InstallmentQuestion =
  | { kind: "specific"; n: number }
  | { kind: "open" }
  | null;

export interface InstallmentAnswerInput {
  valorTotal: number;       // total com juros (config._valorComJuros)
  valorPrincipal: number;   // principal sem juros
  discountIndex: number;    // 0..3
  reducedEntry: boolean;    // true se cliente pediu reduzir
  question: InstallmentQuestion;
  /** override do máximo de parcelas; default = getMaxParcelas(valorTotal) */
  maxParcelas?: number;
}

// ── Detecção ──────────────────────────────────────────────────────

/**
 * Sinaliza intenção interrogativa explícita ou implícita.
 * Não exige "?" porque WhatsApp casual omite pontuação.
 */
const QUESTION_INTENT_RX =
  /\?|\bquanto\b|\bqual\b|\bquais\b|\bcomo\s+fica\b|\bem\s+quantas\b|\bsimul[ae]|\bme\s+(manda|mostra|passa|envia)\b/i;

/** Padrões abertos (cliente quer ver opções, sem N específico). */
const OPEN_RX: readonly RegExp[] = [
  /\bquanto\s+fica(m|\s)?\s+(as|a)\s+parcela/i,
  /\bquanto\s+(é|fica|sai|custa)\s+(a\s+)?parcela/i,
  /\bqual\s+(o\s+)?valor\s+(da|de\s+cada|das)\s+parcela/i,
  /\bvalor\s+(da|das)\s+parcela/i,
  /\bme\s+(manda|mostra|passa|envia)\s+(as\s+)?op[çc][oõ]es/i,
  /\bquais?\s+(s[aã]o\s+)?(as\s+)?op[çc][oõ]es/i,
  /\bquais?\s+(s[aã]o\s+)?(as\s+)?condi[çc][oõ]es/i,
  /\bem\s+quantas\s+vezes\b/i,
  /\bcomo\s+fica\s+(o\s+)?parcelamento/i,
  /\bsimul[ae]\b/i,
];

/** Padrões com N explícito (ex.: "em 10x", "em 5 vezes", "5x"). */
const SPECIFIC_N_RX: readonly RegExp[] = [
  /\bem\s+(\d{1,2})\s*x\b/i,
  /\bem\s+(\d{1,2})\s*(?:vezes|parcelas?)\b/i,
  /\b(\d{1,2})\s*x\b/i,
  /\b(\d{1,2})\s*(?:vezes|parcelas?)\b/i,
];

export function detectInstallmentQuestion(message: string): InstallmentQuestion {
  if (!message || typeof message !== "string") return null;
  const text = message.trim();
  if (!text) return null;

  const hasIntent = QUESTION_INTENT_RX.test(text);

  // 1) Pergunta com N específico — só se houver intent interrogativa,
  //    para não capturar declarações como "quero 5x" ou "pode ser em 7x"
  if (hasIntent) {
    for (const rx of SPECIFIC_N_RX) {
      const m = text.match(rx);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n >= 1 && n <= 24) {
          return { kind: "specific", n };
        }
      }
    }
  }

  // 2) Pergunta aberta
  for (const rx of OPEN_RX) {
    if (rx.test(text)) return { kind: "open" };
  }

  return null;
}

// ── Construção da resposta ────────────────────────────────────────

function fmtBRL(v: number): string {
  return v.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Devolve a resposta determinística pronta para enviar.
 * Retorna null quando não há pergunta válida ou quando faltam dados
 * (nesse caso, o caller deve seguir o fluxo normal — nunca inventar).
 *
 * Regra: NÚMERO ANTES DO CTA. Toda resposta começa com "Entrada de R$ X"
 * ou "Em Nx fica entrada de R$ X" e só depois traz a pergunta de fechamento.
 */
export function buildInstallmentAnswer(input: InstallmentAnswerInput): string | null {
  if (!input.question) return null;
  if (!Number.isFinite(input.valorTotal) || input.valorTotal <= 0) return null;
  if (!Number.isFinite(input.valorPrincipal) || input.valorPrincipal <= 0) return null;

  const max = Math.max(1, input.maxParcelas ?? getMaxParcelas(input.valorTotal));

  // ── Pergunta com N específico ──
  if (input.question.kind === "specific") {
    const n = Math.max(1, Math.min(input.question.n, max));
    const offer = buildOffer(
      0,
      input.discountIndex,
      input.valorTotal,
      input.valorPrincipal,
      input.reducedEntry,
      n,
    );

    if (n === 1) {
      return `À vista fica R$ ${fmtBRL(offer.valor)} via PIX. Posso gerar o PIX agora?`;
    }

    return (
      `Em ${n}x fica entrada de R$ ${fmtBRL(offer.entrada)} via PIX + ` +
      `${n}x de R$ ${fmtBRL(offer.valorParcela)}. Posso gerar o PIX da entrada?`
    );
  }

  // ── Pergunta aberta: tabela com 2-3 opções ──
  const candidates = [3, 5, max];
  // Remove duplicatas e mantém ordem
  const seen = new Set<number>();
  const options: number[] = [];
  for (const c of candidates) {
    const v = Math.max(1, Math.min(c, max));
    if (!seen.has(v)) {
      seen.add(v);
      options.push(v);
    }
  }

  // Calcular entrada base com a primeira opção (a entrada não muda com N
  // pois é fração do valor total — então qualquer N serve de referência)
  const sample = buildOffer(
    0,
    input.discountIndex,
    input.valorTotal,
    input.valorPrincipal,
    input.reducedEntry,
    options[0],
  );

  const lines = options.map((n) => {
    const o = buildOffer(
      0,
      input.discountIndex,
      input.valorTotal,
      input.valorPrincipal,
      input.reducedEntry,
      n,
    );
    return `• ${n}x de R$ ${fmtBRL(o.valorParcela)}`;
  });

  return (
    `Entrada de R$ ${fmtBRL(sample.entrada)} via PIX e o restante parcelado:\n` +
    `${lines.join("\n")}\n` +
    `Qual número de parcelas fica melhor para você?`
  );
}
