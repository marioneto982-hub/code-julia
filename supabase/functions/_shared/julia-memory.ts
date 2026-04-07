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
  flags: {
    jaPagou: boolean;
    pediuHumano: boolean;
    contestouDivida: boolean;
    aceitouProposta: boolean;
    informouDesemprego: boolean;
    informouDoenca: boolean;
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
  };

  let ultimaOferta: string | null = null;
  let dataPrometida: string | null = null;
  let parcelasPedidas: number | null = null;
  let ultimaPergunta = "";
  let ultimaIntencao = currentClassification?.intent || "unclear";

  // Analyze history
  for (const msg of historyMessages) {
    const lower = msg.content.toLowerCase();

    if (msg.role === "user") {
      if (/já paguei|já pagou|já foi pago|paguei ontem|paguei hoje/i.test(lower)) flags.jaPagou = true;
      if (/quero falar com|atendente|pessoa real|humano/i.test(lower)) flags.pediuHumano = true;
      if (/não devo|não é meu|errado|engano|não reconheço/i.test(lower)) flags.contestouDivida = true;
      if (/aceito|topo|fechado|pode ser|combinado|ok|sim/i.test(lower)) flags.aceitouProposta = true;
      if (/desempregado|desemprego|sem emprego|perdi o emprego/i.test(lower)) flags.informouDesemprego = true;
      if (/doente|hospital|internado|cirurgia|tratamento/i.test(lower)) flags.informouDoenca = true;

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
      // Track last offer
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
  if (flags.aceitouProposta) parts.push("Cliente aceitou proposta");
  if (ultimaOferta) parts.push("Proposta foi apresentada");
  const resumo = parts.length > 0 ? parts.join(". ") + "." : "Conversa em andamento.";

  return {
    resumo,
    ultimaIntencao: ultimaIntencao,
    ultimaPergunta,
    ultimaOferta,
    dataPrometida,
    parcelasPedidas,
    flags,
  };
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
