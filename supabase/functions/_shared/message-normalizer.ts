/**
 * RECUPERACRM — Message Normalizer
 * 
 * Normaliza mensagens de devedores: abreviações, gírias, 
 * respostas curtas dependentes de contexto, emojis textuais.
 */

const ABBREVIATION_MAP: Record<string, string> = {
  "vc": "você",
  "vcs": "vocês",
  "tb": "também",
  "tbm": "também",
  "pq": "porque",
  "q": "que",
  "cmg": "comigo",
  "pfv": "por favor",
  "pfvr": "por favor",
  "p": "para",
  "pra": "para",
  "pro": "para o",
  "td": "tudo",
  "tds": "todos",
  "msg": "mensagem",
  "n": "não",
  "nao": "não",
  "eh": "é",
  "hj": "hoje",
  "amnh": "amanhã",
  "qdo": "quando",
  "qnd": "quando",
  "vlr": "valor",
  "pgto": "pagamento",
  "pgt": "pagamento",
  "qto": "quanto",
  "qts": "quantas",
  "obg": "obrigado",
  "obgd": "obrigado",
  "obgda": "obrigada",
  "blz": "beleza",
  "flw": "falou",
  "dps": "depois",
  "mto": "muito",
  "mt": "muito",
  "msm": "mesmo",
  "vdd": "verdade",
  "nd": "nada",
  "ngm": "ninguém",
  "gnt": "gente",
  "bom": "bom",
  "boa": "boa",
  "rs": "",
  "kk": "",
  "kkk": "",
  "kkkk": "",
  "haha": "",
  "hahaha": "",
  // ── Regionalismos BR ──
  "cê": "você",
  "ce": "você",
  "num": "não",
  "neh": "né",
  "ne": "né",
  "tá": "está",
  "ta": "está",
  "tô": "estou",
  "to": "estou",
  "pô": "poxa",
  "po": "poxa",
  "fi": "filho",
  "memo": "mesmo",
  "mermo": "mesmo",
  "véi": "velho",
  "vei": "velho",
  "sô": "senhor",
  "so": "senhor",
  "uai": "",
  "trem": "coisa",
  "nois": "nós",
  "nóis": "nós",
  "bão": "bom",
  "bao": "bom",
  "demais": "demais",
  "dimais": "demais",
  "caba": "cara",
  "muié": "mulher",
  "homi": "homem",
  "oxe": "",
  "oxente": "",
  "vixe": "",
  "eita": "",
  "eitcha": "",
  "né": "não é",
  "tmj": "estamos juntos",
  "sdds": "saudades",
  "pdc": "pode crer",
  "plmds": "pelo amor de deus",
  "plmdds": "pelo amor de deus",
  "slk": "moleque",
  "tlgd": "entendeu",
  "mn": "mano",
  "mano": "mano",
  "mlk": "moleque",
  "ngc": "negócio",
  "brtt": "bruto",
  "fzr": "fazer",
  "dnv": "de novo",
  "cmg": "comigo",
  "ctg": "contigo",
  "dms": "demais",
  "vrdd": "verdade",
  "sqn": "só que não",
  "vtnc": "",
  "pqp": "",
  "fdp": "",
  "vsf": "",
};

/**
 * Expande abreviações comuns em texto de WhatsApp brasileiro.
 */
export function expandAbbreviations(text: string): string {
  if (!text) return "";
  const words = text.split(/\s+/);
  return words
    .map((w) => {
      const lower = w.toLowerCase().replace(/[.,!?]+$/, "");
      const suffix = w.slice(lower.length);
      const expanded = ABBREVIATION_MAP[lower];
      return expanded !== undefined ? (expanded + suffix) : w;
    })
    .filter(Boolean)
    .join(" ")
    .trim();
}

/**
 * Normaliza a mensagem completa: trim, lowercase, expansão de abreviações,
 * remoção de espaços múltiplos.
 */
export function normalizeMessage(raw: string): string {
  if (!raw) return "";
  let text = raw.trim();
  // Remove zero-width chars
  text = text.replace(/[\u200B-\u200D\uFEFF]/g, "");
  // Normalize whitespace
  text = text.replace(/\s+/g, " ");
  // Expand abbreviations
  text = expandAbbreviations(text);
  return text.trim();
}

/**
 * Detecta se a mensagem é "curta e dependente de contexto"
 * (< 4 palavras, sem verbo claro, precisa do histórico para interpretar).
 */
export function isContextDependentShortMessage(message: string): boolean {
  const normalized = normalizeMessage(message).toLowerCase();
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length > 4) return false;

  // These short messages have clear standalone meaning
  const STANDALONE = new Set([
    "sim", "não", "ok", "pode", "aceito", "topo", "fechado",
    "combinado", "certo", "correto", "errado", "talvez",
    "obrigado", "obrigada", "tchau", "até", "beleza",
  ]);
  if (words.length === 1 && STANDALONE.has(words[0])) return false;

  // Demonstrative pronouns / relative references → context-dependent
  const CONTEXT_DEPS = ["esse", "essa", "este", "esta", "isso", "isto",
    "aquele", "aquela", "aquilo", "dele", "dela", "nisso", "nesse",
    "nessa", "desse", "dessa", "qual", "como"];
  if (words.some((w) => CONTEXT_DEPS.includes(w))) return true;

  // Very short with no clear verb
  if (words.length <= 2) return true;

  return false;
}

/**
 * Extrai valor monetário da mensagem, se houver.
 */
export function extractMonetaryValue(message: string): number | null {
  const match = message.match(/R\$\s*([\d.,]+)/i) ||
    message.match(/(\d{1,3}(?:\.\d{3})*(?:,\d{2}))\b/) ||
    message.match(/(\d+)\s*(?:reais|conto)/i);
  if (!match) return null;
  const raw = match[1].replace(/\./g, "").replace(",", ".");
  const val = parseFloat(raw);
  return isNaN(val) ? null : val;
}

/**
 * Extrai data mencionada na mensagem.
 */
export function extractDateReference(message: string): string | null {
  const lower = message.toLowerCase();
  if (/\bhoje\b/.test(lower)) return "hoje";
  if (/\bamanhã?\b/.test(lower)) return "amanhã";
  const dateMatch = message.match(/dia\s+(\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?)?)/i);
  if (dateMatch) return `dia ${dateMatch[1]}`;
  const fullDate = message.match(/(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/);
  if (fullDate) return fullDate[1];
  return null;
}

/**
 * Extrai número de parcelas mencionado.
 */
export function extractInstallments(message: string): number | null {
  const match = message.match(/(\d{1,2})\s*(?:x|vezes|parcelas?)/i) ||
    message.match(/(?:em|parcelar em)\s*(\d{1,2})/i);
  if (!match) return null;
  const n = parseInt(match[1]);
  return n > 0 && n <= 60 ? n : null;
}
