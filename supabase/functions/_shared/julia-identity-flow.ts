/**
 * Regras determinísticas: confirmação de identidade (Fase 1) e negação do CPF mascarado (Fase 2).
 * Extraído do ai-agent para testes e auditoria.
 */

export function normalizeForMatch(text: string | null | undefined): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[!?.…,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Negação explícita de identidade — bloqueia avanço por cumprimento genérico. */
export function isExplicitIdentityDenial(message: string): boolean {
  const normalized = normalizeForMatch(message);
  if (/\bnao\b.*\bpode\b|\bnao\b.*\btem\b/.test(normalized)) return false;
  return /\bnao sou\b|\bnao sou eu\b|\bnao e (ele|ela|meu|minha|o meu|a minha)\b|\bnumero errado\b|\berrado\b|\bengano\b|\bnao conheco\b|\bpessoa errada\b|\bnao sou ele\b|\bnao sou ela\b/i.test(
    normalized,
  );
}

/**
 * Resposta à pergunta do CPF mascarado (sim/não).
 * Evita tratar "não sei" / "não lembro" como negação do cadastro (causava escalação indevida).
 */
export function isCpfMaskedDenial(message: string): boolean {
  const n = normalizeForMatch(message);
  if (
    /\bnao sei\b|\bnao tenho certeza\b|\bnao lembro\b|\btalvez\b|\bsem certeza\b|\bnao confirmo\b|\bpreciso ver\b/i.test(
      n,
    )
  ) {
    return false;
  }
  const trimmed = message.trim();
  if (/^(?:n[aã]o|nao)[.!?\s]*$/i.test(trimmed)) return true;
  return /\bnao\s+(sou|sou\s+eu|conhe[cç]o|[eé]\s+(o\s+)?meu|[eé]\s+(ele|ela|o\s+cadastro))\b|\bnao\s+[eé]\s+esse\b|\bcpf\s+errado\b|\bengano\b|\bpessoa\s+errada\b|\bnumero\s+errado\b|\bincorreto\b|\boutro\s+(cpf|cadastro)\b/i
    .test(n);
}

/**
 * Fase 1: confirmação válida após "Falo com [nome]?".
 * Não conta cumprimento solto ("oi", "boa tarde", "fala") como confirmação de identidade.
 */
export function isPhase1IdentityAck(message: string, isPositiveConfirmation: boolean): boolean {
  if (isPositiveConfirmation) return true;
  if (isExplicitIdentityDenial(message)) return false;
  const n = normalizeForMatch(message);
  const strong = [
    /\bsou eu\b/,
    /\bsou o\b/,
    /\bsou a\b/,
    /\b(sou o mesmo|sou a mesma|sou mesmo|sou mesma)\b/,
    /\b(ele mesmo|ela mesma)\b/,
    /\b(e ele|e ela)\b/,
    /\bsim\b.*\b(e ele|e ela)\b/,
    /\b(eu mesmo|eu mesma)\b/,
    /\bsou ele\b/,
    /\bsou ela\b/,
    /\bcomigo\b/,
    /\be comigo\b/,
    /\bconfirmo\b/,
    /\bisso mesmo\b/,
    /\bpositivo\b/,
    /\bafirmativo\b/,
    /\bclaro\b/,
    /\bcom certeza\b/,
    /\bcerteza\b/,
    /\bpode falar\b/,
    /\bpode falar sim\b/,
    /\bsim pode falar\b/,
    /\bcom ele\b/,
    /\bcom ela\b/,
    /\bsim senhor\b/,
    /\bsim senhora\b/,
  ];
  return strong.some((p) => p.test(n));
}
