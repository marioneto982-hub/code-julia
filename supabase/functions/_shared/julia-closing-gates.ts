import { isExplicitAcceptance, isExplicitRejection } from "./julia-system-prompt.ts";

/**
 * ETAPA 4 — Aceites vagos: nunca devem avançar para fechamento, mesmo com
 * oferta na última fala da Júlia. São continuação de negociação, não acordo.
 */
const VAGUE_ACCEPT_RX =
  /\b(acho\s+que|talvez|quem\s+sabe|vou\s+ver|deixa\s+eu\s+pensar|preciso\s+pensar|me\s+d[aá]\s+um\s+tempo|n[aã]o\s+sei|vou\s+pensar|quase|t[aá]\s+(quase|chegando))\b/i;

/**
 * ETAPA 4 — Objeção de capacidade financeira ("não tenho esse valor",
 * "não tenho esse dinheiro"). REJECTION_PATTERNS originais não cobrem todas
 * as variações; mantemos local para não alargar contrato global.
 */
const CANNOT_AFFORD_RX =
  /\bn[aã]o\s+tenho\s+(esse|este|tudo\s+isso|todo\s+esse|tanto)\s*(valor|dinheiro|grana)?\b|\bn[aã]o\s+tenho\s+(como|condi[cç][aã]o)\s+pagar\b/i;

/**
 * ETAPA 6 — Contestação de dívida ("não devo", "não é minha", "não reconheço").
 * Contestação NÃO é aceite de negociação — é debt_denial. Bloquear fechamento
 * mesmo que o classificador erre o intent.
 */
const DEBT_DENIAL_RX =
  /\bn[aã]o\s+devo\b|\bn[aã]o\s+(é|e)\s+minha\b|\bn[aã]o\s+reconhe[cç]o\b|\bn[aã]o\s+conhe[cç]o\b|\bj[aá]\s+paguei\b/i;

/**
 * ETAPA 6 — Acolhimento / hardship: cliente descreve situação difícil sem
 * aceitar. NÃO é aceite — é momento que pede empatia, não fechamento precoce.
 * Conservador: só dispara se aparecer expressão explícita de dificuldade.
 */
const HARDSHIP_RX =
  /\bmomento\s+dif[ií]cil\b|\bpassando\s+(por\s+)?(um\s+)?momento\b|\best[aá]\s+(dif[ií]cil|complicad[oa]|apertad[oa])\b|\bdesempregad[oa]\b|\bperdi\s+o\s+emprego\b|\bestou\s+sem\s+(emprego|trabalho|grana)\b/i;

/** Proposta “fechável” na última mensagem da Júlia — estreito para não rotular todo “ok” como aceite após texto genérico. */
export function didOfferProposal(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text;
  return (
    /\d{1,2}\s*x\s*de\s*R\$/i.test(t) ||
    /entrada\s+de\s+R\$\s*[\d.,]+/i.test(t) ||
    /ficamos com entrada de R\$/i.test(t) ||
    /Então ficamos com entrada/i.test(t) ||
    /Posso gerar o PIX da entrada/i.test(t) ||
    /(confirma|confirme).{0,80}(entrada|parcela|valores|fech)/i.test(t)
  );
}

/** Aceite “forte” — não exige oferta recente; frases fracas (ok, pode ser) precisam de contexto. */
export function isStrongExplicitClosingPhrase(userMsg: string): boolean {
  return /\b(aceito|fechado|quero fechar|combinado|vamos fechar|\btopo\b|manda o pix|pode mandar|pode cobrar|fechamos|sim[,.\s]*(quero|pode)|quero[,.\s]*sim)\b/i.test(userMsg);
}

/**
 * Objeção de valor coloquial estreita (classificador pode falhar).
 * Exclui contestação “já paguei” / “não devo” no texto original (NFD strip quebra matching de “não” só com [aã]).
 */
export function narrowPriceObjection(message: string): boolean {
  const lower = message.toLowerCase();
  if (/j[aá]\s*paguei|n[aã]o\s+devo/.test(lower)) return false;
  const ascii = lower.normalize("NFD").replace(/\p{M}/gu, "");
  if (/\bja\s*paguei\b|\bnao\s+devo\b/.test(ascii)) return false;
  return /\b(ta|esta)\s+caro\b|\bmuito\s+caro\b|\bficou\s+caro\b|\bcaro\s+demais\b/i.test(ascii);
}

/** Permite tratar intents de fechamento com base no texto do cliente e no contexto da última oferta. */
export function closingIntentAllowed(
  intent: string,
  userMsg: string,
  positiveConf: boolean,
  lastOfferContext: boolean,
): boolean {
  const u = userMsg.trim();

  // ETAPA 4: travas duras antes de qualquer outra avaliação.
  // Frase forte vence todos os bloqueios — aceite explícito do cliente é prioritário.
  if (isStrongExplicitClosingPhrase(u)) return true;
  // Rejeição explícita NUNCA vira fechamento.
  if (isExplicitRejection(u)) return false;
  // Objeção de preço coloquial NUNCA vira fechamento.
  if (narrowPriceObjection(u)) return false;
  // Vagueza ("acho que", "talvez", "vou ver"...) nunca avança, nem com oferta.
  if (VAGUE_ACCEPT_RX.test(u)) return false;
  // "Não tenho esse valor" / "não tenho como pagar" — incapacidade ≠ aceite.
  if (CANNOT_AFFORD_RX.test(u)) return false;
  // Contestação de dívida ("não devo", "não reconheço") nunca vira fechamento.
  if (DEBT_DENIAL_RX.test(u)) return false;
  // Hardship/acolhimento ("momento difícil", "desempregado") não é aceite.
  if (HARDSHIP_RX.test(u)) return false;

  if (
    /\bcomo funciona\b|\bcomo eu pago\b|\bquanto\s*(seria|é|iria ser)\s*(a\s*)?entrada\b|\bquanto\s*custa\s*a\s*entrada/i.test(u) &&
    intent !== "promise_to_pay"
  ) {
    return false;
  }
  if (intent === "promise_to_pay") return true;
  if (isExplicitAcceptance(u)) {
    if (isStrongExplicitClosingPhrase(u)) return true;
    return positiveConf && lastOfferContext;
  }
  if (intent === "payment_intent_high") {
    if (/manda|pix|gerar|boleto|quitar|fech|pagar\s+(tudo|agora)/i.test(u)) return true;
    return lastOfferContext;
  }
  if (intent === "acceptance") {
    return positiveConf && lastOfferContext;
  }
  return true;
}
