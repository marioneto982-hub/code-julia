/**
 * RECUPERACRM — Julia Short-Term Memory
 * 
 * Mantém contexto da conversa para evitar repetições e 
 * manter coerência entre turnos.
 */

export interface ShortTermMemory {
  resumo: string;               // resumo curto da conversa até agora
  ultimaIntencao: string;       // última intenção classificada
  ultimaPergunta: string;       // última pergunta que Julia fez
  ultimaOferta: string | null;  // última proposta de pagamento
  dataPrometida: string | null; // data que o devedor prometeu pagar
  parcelasPedidas: number | null;
  /** Propostas que o devedor recusou explicitamente — não repetir */
  explicitRefusals: string[];
  flags: {
    jaPagou: boolean;
    pediuHumano: boolean;
    contestouDivida: boolean;
    aceitouProposta: boolean;
    informouDesemprego: boolean;
    informouDoenca: boolean;
    /** Golpe, fraude, desconfiança forte no canal */
    mencionouGolpeOuFraude: boolean;
    /** Fome, desespero financeiro extremo descrito pelo cliente */
    situacaoFinanceiraExtrema: boolean;
    /** Pedido de prova por e-mail, comprovante formal fora do fluxo */
    pediuProvaFormalOuEmail: boolean;
    /** Ameaça legal, exposição, processo */
    ameacaOuPressaoPublica: boolean;
  };
}

/**
 * Builds short-term memory from conversation history.
 */
export function buildShortTermMemory(
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>,
  currentClassification?: { intent: string },
): ShortTermMemory {
  const flags = {
    jaPagou: false,
    pediuHumano: false,
    contestouDivida: false,
    aceitouProposta: false,
    informouDesemprego: false,
    informouDoenca: false,
    mencionouGolpeOuFraude: false,
    situacaoFinanceiraExtrema: false,
    pediuProvaFormalOuEmail: false,
    ameacaOuPressaoPublica: false,
  };

  let ultimaOferta: string | null = null;
  let dataPrometida: string | null = null;
  let parcelasPedidas: number | null = null;
  let ultimaPergunta = "";
  let ultimaIntencao = currentClassification?.intent || "unclear";
  const explicitRefusals: string[] = [];

  const REFUSAL_RE = /não aceito|não quero|muito caro|não consigo pagar isso|não dá|tá caro|impossível|não tenho condição|não posso|recuso|nem pensar|absurdo/i;

  // Analyze history
  let lastAssistantOffer: string | null = null;
  for (const msg of historyMessages) {
    const lower = msg.content.toLowerCase();

    if (msg.role === "assistant") {
      // Track last offer (before we check user refusal)
      if (/\d+x de R\$|parcela|à vista|parcelamento|R\$.*desc/i.test(msg.content)) {
        lastAssistantOffer = msg.content;
      }
    }

    if (msg.role === "user") {
      if (/já paguei|já pagou|já foi pago|paguei ontem|paguei hoje/i.test(lower)) flags.jaPagou = true;
      if (/quero falar com|atendente|pessoa real|humano/i.test(lower)) flags.pediuHumano = true;
      if (/não devo|não é meu|errado|engano|não reconheço/i.test(lower)) flags.contestouDivida = true;
      if (/aceito|topo|fechado|pode ser|combinado|ok|sim/i.test(lower)) flags.aceitouProposta = true;
      if (/desempregado|desemprego|sem emprego|perdi o emprego/i.test(lower)) flags.informouDesemprego = true;
      if (/doente|hospital|internado|cirurgia|tratamento/i.test(lower)) flags.informouDoenca = true;
      if (/golpe|golpista|fraude|desconfio|desconfian[cç]a|n[aã]o confio/i.test(lower)) {
        flags.mencionouGolpeOuFraude = true;
      }
      if (/passando fome|sem dinheiro nenhum|desesperad[oa]|n[aã]o tenho nem|fome/i.test(lower)) {
        flags.situacaoFinanceiraExtrema = true;
      }
      if (/manda.*e-?mail|por e-?mail|comprovante oficial|nota fiscal|mande.*escrito|quero.*por escrito/i.test(lower)) {
        flags.pediuProvaFormalOuEmail = true;
      }
      if (/processo|advogado|procon|vou expor|expor na internet|reclame aqui|vou denunciar/i.test(lower)) {
        flags.ameacaOuPressaoPublica = true;
      }

      // Detect explicit refusal of the last offer
      if (REFUSAL_RE.test(lower) && lastAssistantOffer) {
        const offerSnippet = lastAssistantOffer.length > 120
          ? lastAssistantOffer.slice(0, 120) + "..."
          : lastAssistantOffer;
        if (!explicitRefusals.includes(offerSnippet)) {
          explicitRefusals.push(offerSnippet);
        }
      }

      // Extract installments from user messages
      const parcMatch = lower.match(/(\d{1,2})\s*(?:x|vezes|parcelas?)/i);
      if (parcMatch) parcelasPedidas = parseInt(parcMatch[1]);

      // Extract promised date
      const dateMatch = lower.match(/dia\s+(\d{1,2}(?:\/\d{1,2})?)/i);
      if (dateMatch) dataPrometida = `dia ${dateMatch[1]}`;
    }

    if (msg.role === "assistant") {
      // Track last question
      if (msg.content.includes("?")) {
        ultimaPergunta = msg.content;
      }
      // Track last offer (update for next iteration)
      if (/\d+x de R\$|parcela|à vista|parcelamento|R\$.*desc/i.test(msg.content)) {
        ultimaOferta = msg.content;
      }
    }
  }

  // Build summary
  const parts: string[] = [];
  if (flags.jaPagou) parts.push("Cliente alega já ter pago");
  if (flags.contestouDivida) parts.push("Cliente contesta a dívida");
  if (flags.pediuHumano) parts.push("Cliente pediu atendente humano");
  if (flags.informouDesemprego) parts.push("Cliente informou desemprego");
  if (flags.informouDoenca) parts.push("Cliente informou problemas de saúde");
  if (flags.mencionouGolpeOuFraude) parts.push("Cliente demonstrou desconfiança ou medo de fraude");
  if (flags.situacaoFinanceiraExtrema) parts.push("Cliente descreveu situação financeira muito difícil");
  if (flags.pediuProvaFormalOuEmail) parts.push("Cliente pediu prova formal ou canal escrito");
  if (flags.ameacaOuPressaoPublica) parts.push("Cliente mencionou ameaça legal ou exposição pública");
  if (flags.aceitouProposta) parts.push("Cliente aceitou proposta");
  if (ultimaOferta) parts.push("Proposta foi apresentada");
  if (explicitRefusals.length > 0) parts.push(`Cliente recusou ${explicitRefusals.length} proposta(s)`);
  const resumo = parts.length > 0 ? parts.join(". ") + "." : "Conversa em andamento.";

  return {
    resumo,
    ultimaIntencao: ultimaIntencao,
    ultimaPergunta,
    ultimaOferta,
    dataPrometida,
    parcelasPedidas,
    explicitRefusals,
    flags,
  };
}

// ── ETAPA 3: anti-loop semântico ─────────────────────────────────
//
// Limites de wouldRepeatQuestion (overlap textual >60%):
// - não enxerga "cliente fez pergunta de valor e você só devolveu CTA"
// - reescritas pequenas (sinônimos) escapam mesmo sendo o mesmo CTA
//
// detectStuckRecondution é uma trava determinística, complementar:
// se o usuário pediu valor financeiro e a resposta proposta NÃO traz
// número, e a última fala da Júlia também não trouxe número, é loop.

/** Detecta intent de pedido de valor financeiro (parcela / total / opções). */
const FINANCIAL_QUESTION_RX =
  /\b(quanto|qual|quais|quantas\s+vezes|me\s+(manda|mostra|passa|envia)|simul[ae])\b[\s\S]{0,40}\b(parcela|parcelas|valor|fica|ficam|opç[oõ]es|condi[cç][oõ]es|vezes|x\b)/i;

/** "Pergunta sobre valor" mais frouxa: aceita formas curtas e reformulações. */
const SHORT_FINANCIAL_RX =
  /\bfica\s+quanto\b|\bquanto\s+sai\b|\bquanto\s+vai\s+ficar\b|\bem\s+\d{1,2}\s*x\b.*\?|\bvalor\s+(da|das)\s+parcelas?\b|\be\s+o\s+valor\s+(da|das)\s+parcelas?\b/i;

/** Operacionais que NÃO são pedido de valor (continuam dúvida). */
const OPERATIONAL_DOUBT_RX =
  /\bcomo\s+funciona\b|\bcomo\s+(eu\s+)?pago\b|\bo\s+que\s+[eé]\s+pix\b/i;

/** Aceite explícito — não pode ser confundido com pergunta nova. */
const EXPLICIT_ACCEPTANCE_RX =
  /\b(aceito|fechado|combinado|topo|fechamos|quero\s+fechar|manda\s+o\s+pix|pode\s+mandar)\b/i;

/** Resposta tem número monetário concreto? */
function hasMoneyValue(text: string | null | undefined): boolean {
  if (!text) return false;
  return /R\$\s*[\d.,]+/.test(text);
}

/** É uma resposta que basicamente só faz o CTA "quantas parcelas / qual N"? */
function isCtaQuestionAboutInstallments(text: string): boolean {
  return /quantas?\s+parcelas?|quantas?\s+vezes|quantas\s+x\b|qual\s+(o\s+)?n[uú]mero\s+de\s+parcelas|quanta?s? voc[eê] gostaria/i.test(
    text,
  );
}

export interface StuckReconductionInput {
  userMessage: string;
  proposedResponse: string;
  lastAssistantMessage: string | null;
}

/**
 * Trava semântica: indica que estamos prestes a entrar em loop de recondução
 * vazia. Quando true, o caller deve substituir a resposta por uma que traga
 * números (ex.: usar buildInstallmentAnswer) — nunca repetir o CTA cru.
 *
 * Conservador por design: só dispara se as 3 condições baterem.
 */
export function detectStuckRecondution(input: StuckReconductionInput): boolean {
  const u = (input.userMessage || "").trim();
  if (!u) return false;

  // Aceite explícito não é pergunta nova → não é loop, é fechamento.
  if (EXPLICIT_ACCEPTANCE_RX.test(u)) return false;

  // Dúvida operacional pura ("como funciona?") não é pedido de valor.
  if (OPERATIONAL_DOUBT_RX.test(u) && !FINANCIAL_QUESTION_RX.test(u)) return false;

  const isFinancialAsk =
    FINANCIAL_QUESTION_RX.test(u) || SHORT_FINANCIAL_RX.test(u);
  if (!isFinancialAsk) return false;

  // Resposta proposta traz número? então não é loop.
  if (hasMoneyValue(input.proposedResponse)) return false;

  // Resposta proposta é um CTA de "quantas parcelas?" sem valor → é o sintoma.
  if (!isCtaQuestionAboutInstallments(input.proposedResponse)) return false;

  // Última fala da Júlia também não trouxe número (ou não existe ainda)
  // → estamos no ciclo cego.
  if (hasMoneyValue(input.lastAssistantMessage)) return false;

  return true;
}

/**
 * Checks if Julia is about to repeat a question already answered.
 */
export function wouldRepeatQuestion(
  proposedResponse: string,
  memory: ShortTermMemory,
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>,
): boolean {
  if (!proposedResponse.includes("?")) return false;

  // Check if the same question pattern was already asked
  const proposedLower = proposedResponse.toLowerCase();
  const lastFewAssistant = historyMessages
    .filter((m) => m.role === "assistant")
    .slice(-3)
    .map((m) => m.content.toLowerCase());

  for (const prev of lastFewAssistant) {
    // Simple similarity: check if >60% of words overlap
    const propWords = new Set(proposedLower.split(/\s+/));
    const prevWords = new Set(prev.split(/\s+/));
    const overlap = [...propWords].filter((w) => prevWords.has(w)).length;
    const similarity = overlap / Math.max(propWords.size, 1);
    if (similarity > 0.6) return true;
  }

  return false;
}
